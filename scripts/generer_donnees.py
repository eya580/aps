"""
Générateur des jeux de données de départ — Projet APS, Module 2 (TSP bi-objectif).

Produit, pour chaque taille d'instance (S, M, L), une AFFECTATION points de vente -> entrepôts
au format d'échange de la section 5 du cahier des charges :
  - chaque point de vente : identifiant, coordonnées, demande, entrepôt affecté
  - les entrepôts : coordonnées, capacité
  - un identifiant de scénario
Source : données générées (source B du cahier des charges), emprise géographique de la Tunisie.

Les matrices de distances et de temps ne sont PAS stockées : le module 2 les calcule
(section 5 « Entrée du module 2 ») avec les paramètres et la graine enregistrés dans le fichier.

Usage :  python generer_donnees.py            (régénère tout dans ../data)
"""
import json
import math
from pathlib import Path

import numpy as np
import pandas as pd

GRAINE = 2026
DOSSIER = Path(__file__).resolve().parent.parent / "data" / "generees"

# Villes tunisiennes (lat, lon approximatives des centres) utilisées comme entrepôts
VILLES_ENTREPOTS = {
    "Tunis": (36.806, 10.181), "Sousse": (35.825, 10.608), "Sfax": (34.740, 10.760),
    "Bizerte": (37.274, 9.873), "Gabes": (33.881, 10.098), "Kairouan": (35.678, 10.096),
    "Gafsa": (34.425, 8.784), "Nabeul": (36.456, 10.737), "Beja": (36.725, 9.182),
    "Medenine": (33.354, 10.505),
}
# Centres de demande (villes) autour desquels on place les points de vente.
# Centres côtiers légèrement décalés vers l'intérieur pour limiter les points en mer.
CENTRES_DEMANDE = {
    "Tunis": (36.79, 10.12), "Ariana": (36.86, 10.16), "Ben Arous": (36.74, 10.22),
    "Sousse": (35.81, 10.57), "Monastir": (35.74, 10.78), "Sfax": (34.75, 10.70),
    "Bizerte": (37.25, 9.84), "Gabes": (33.87, 10.05), "Kairouan": (35.68, 10.10),
    "Gafsa": (34.43, 8.78), "Nabeul": (36.47, 10.70), "Beja": (36.73, 9.18),
    "Medenine": (33.35, 10.48), "Jendouba": (36.50, 8.78), "Le Kef": (36.17, 8.71),
    "Siliana": (36.08, 9.37), "Kasserine": (35.17, 8.83), "Sidi Bouzid": (35.04, 9.48),
    "Mahdia": (35.49, 10.99), "Zaghouan": (36.40, 10.14), "Tozeur": (33.92, 8.13),
    "Kebili": (33.70, 8.97), "Tataouine": (32.93, 10.45),
}

INSTANCES = {
    # nom : (entrepôts utilisés, nombre de points de vente)
    "S": (["Tunis", "Sousse", "Sfax"], 20),
    "M": (["Tunis", "Sousse", "Sfax", "Bizerte", "Gabes"], 50),
    "L": (list(VILLES_ENTREPOTS.keys()), 200),
}

PARAMS_MATRICES = {
    "distance": "haversine (km) x facteur_detour",
    "facteur_detour": 1.25,          # route réelle ~25 % plus longue que la ligne droite
    "vitesse_kmh": 60.0,
    "congestion_min": 1.0,           # t_ij = d_ij / vitesse * U(congestion_min, congestion_max)
    "congestion_max": 1.5,
    "matrice_asymetrique": False,    # mettre True pour tirer t_ij et t_ji séparément
    "temps_service_min": 10.0,       # temps de service constant par point de vente
}


def haversine(lat1, lon1, lat2, lon2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def generer_points(rng, n, centres_autorises):
    noms = list(centres_autorises)
    # poids : grandes villes plus probables
    poids = np.array([3.0 if c in ("Tunis", "Ariana", "Ben Arous", "Sfax", "Sousse") else 1.0 for c in noms])
    poids /= poids.sum()
    pts = []
    for k in range(n):
        c = noms[rng.choice(len(noms), p=poids)]
        lat0, lon0 = CENTRES_DEMANDE[c]
        lat = lat0 + rng.normal(0, 0.06)
        lon = lon0 + rng.normal(0, 0.07)
        pts.append({"id": f"PDV{k + 1:03d}", "ville": c,
                    "lat": round(float(lat), 5), "lon": round(float(lon), 5),
                    "demande": int(rng.integers(10, 101))})
    return pts


def affecter_regret(points, entrepots):
    """Glouton par regret avec capacités (méthode du cahier des charges, module 1)."""
    cout = {(p["id"], e["id"]): haversine(p["lat"], p["lon"], e["lat"], e["lon"]) * p["demande"]
            for p in points for e in entrepots}
    reste = {e["id"]: e["capacite"] for e in entrepots}
    non_aff = {p["id"]: p for p in points}
    aff = {}
    while non_aff:
        meilleur = None
        for pid, p in non_aff.items():
            options = sorted((cout[(pid, eid)], eid) for eid in reste if reste[eid] >= p["demande"])
            if not options:
                raise RuntimeError("capacité insuffisante")
            regret = options[1][0] - options[0][0] if len(options) > 1 else float("inf")
            if meilleur is None or regret > meilleur[0]:
                meilleur = (regret, pid, options[0][1])
        _, pid, eid = meilleur
        aff[pid] = eid
        reste[eid] -= non_aff[pid]["demande"]
        del non_aff[pid]
    return aff, cout


def construire_instance(nom, villes_e, n, rng):
    # centres de demande : ceux proches (< 150 km) d'au moins un entrepôt de l'instance
    centres = [c for c, (la, lo) in CENTRES_DEMANDE.items()
               if min(haversine(la, lo, *VILLES_ENTREPOTS[v]) for v in villes_e) < 150]
    points = generer_points(rng, n, centres)
    dem_tot = sum(p["demande"] for p in points)
    facteur_cap = float(rng.uniform(1.2, 1.5))
    cap = math.ceil(dem_tot * facteur_cap / len(villes_e))
    entrepots = [{"id": f"E{j + 1:02d}", "nom": v, "lat": VILLES_ENTREPOTS[v][0],
                  "lon": VILLES_ENTREPOTS[v][1], "capacite": cap} for j, v in enumerate(villes_e)]
    aff, cout = affecter_regret(points, entrepots)
    for p in points:
        p["entrepot"] = aff[p["id"]]
    cout_total = sum(cout[(p["id"], p["entrepot"])] for p in points)
    return {
        "scenario_id": f"TN-{nom}-seed{GRAINE}",
        "source": "B - données générées (cahier des charges, section 6)",
        "graine": GRAINE,
        "graine_matrices": GRAINE + 1,
        "methode_affectation": "glouton par regret, coût = distance haversine (km) x demande",
        "cout_affectation": round(cout_total, 1),
        "facteur_capacite": round(facteur_cap, 3),
        "parametres_matrices": PARAMS_MATRICES,
        "entrepots": entrepots,
        "points_de_vente": points,
    }


def main():
    DOSSIER.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(GRAINE)
    resume = []
    for nom, (villes_e, n) in INSTANCES.items():
        inst = construire_instance(nom, villes_e, n, rng)
        (DOSSIER / f"affectation_{nom}.json").write_text(
            json.dumps(inst, ensure_ascii=False, indent=2), encoding="utf-8")
        df = pd.DataFrame(inst["points_de_vente"])
        df.insert(0, "scenario_id", inst["scenario_id"])
        df.to_csv(DOSSIER / f"affectation_{nom}_points.csv", index=False)
        pd.DataFrame(inst["entrepots"]).assign(scenario_id=inst["scenario_id"]).to_csv(
            DOSSIER / f"affectation_{nom}_entrepots.csv", index=False)
        charge = df.groupby("entrepot")["demande"].agg(["count", "sum"])
        for e in inst["entrepots"]:
            c = charge.loc[e["id"]] if e["id"] in charge.index else {"count": 0, "sum": 0}
            resume.append({"instance": nom, "entrepot": e["id"], "ville": e["nom"],
                           "nb_pdv": int(c["count"]), "charge": int(c["sum"]),
                           "capacite": e["capacite"],
                           "taux_util_%": round(100 * c["sum"] / e["capacite"], 1)})
    pd.DataFrame(resume).to_csv(DOSSIER / "resume_instances.csv", index=False)
    print(pd.DataFrame(resume).to_string(index=False))


if __name__ == "__main__":
    main()
