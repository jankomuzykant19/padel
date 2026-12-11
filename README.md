# Punto

Mobilna aplikacja do prowadzenia sesji padla w formatach Americano i Mexicano.

## Uruchomienie

1. Utwórz projekt w Supabase i włącz Anonymous Sign-Ins.
2. Wykonaj migracje z `supabase/migrations`.
3. Skopiuj `.env.example` do `.env.local` i uzupełnij dane projektu.
4. Uruchom aplikację:

```bash
npm install
npm run dev
```

## Kontrole jakości

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Wdrożenie

Projekt jest gotowy do wdrożenia na Vercel. Dodaj tam te same zmienne środowiskowe co w `.env.local`.
