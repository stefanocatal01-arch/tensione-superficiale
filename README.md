# Tensione superficiale

Simulatore interattivo 3D: un peso deforma un "tappeto elastico" e la deformazione viene bilanciata dalle forze di tensione superficiale distribuite radialmente.

## Cosa mostra

- Forza peso **P = m·g** (freccia rossa)
- Forze elastiche radiali del tappeto (frecce verdi), somma verticale = P all'equilibrio
- Deformazione Δy, compressione del corpo, inclinazione del tappeto
- Preset di gravità: Luna, Marte, Terra, Giove

## Stack

- Next.js (export statico) + React + TypeScript
- Three.js per la scena 3D
- Tailwind CSS v4 (stile "laboratorio" dark)

## Sviluppo

```bash
npm install
npm run dev
```

## Build (GitHub Pages)

```bash
npm run build
```

Il deploy è automatico via GitHub Actions (`.github/workflows/deploy.yml`) con `NEXT_PUBLIC_BASE_PATH=/<nome-repo>`.
