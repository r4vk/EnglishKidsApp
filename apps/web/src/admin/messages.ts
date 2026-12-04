import { AdminApiError } from "./api.js";

const MESSAGES: Record<string, string> = {
  number_taken: "Rozdział o tym numerze już istnieje.",
  too_few_words: "Do publikacji potrzeba co najmniej 2 zatwierdzonych słówek z obrazkiem i nagraniem.",
  no_english: "Słówko nie ma jeszcze angielskiego. Wpisz je albo poczekaj na tłumaczenie.",
  incomplete: "Słówko potrzebuje obrazka i nagrania, zanim da się je zatwierdzić.",
  unsupported_media: "Tego pliku nie da się użyć. Obrazek: JPG, PNG, WebP, GIF lub SVG. Nagranie: MP3.",
  too_large: "Plik jest za duży (obrazek do 10 MB, nagranie do 2 MB).",
  cover_not_in_chapter: "Okładką może być tylko słówko z tego rozdziału.",
  invalid: "Sprawdź pola formularza.",
  text_required: "Słówko bez angielskiego musi mieć polski — wpisz jedno albo drugie.",
  not_found: "Tego już nie ma — odśwież stronę.",
  forbidden: "To konto nie ma dostępu do panelu.",
  nothing_to_retry: "Nie ma nieudanych zadań do ponowienia — odśwież stronę.",
  cross_site: "Żądanie odrzucone. Odśwież stronę panelu.",
  session_expired: "Sesja wygasła — ładuję stronę ponownie…",
  session_expired_again:
    "Logowanie się nie odnowiło. Odśwież stronę ręcznie; jeśli to się powtarza, sprawdź konfigurację Cloudflare Access.",
  unauthorized:
    "Aplikacja nie przyjęła logowania Cloudflare Access. Sprawdź EK_CF_ACCESS_AUD i EK_CF_ACCESS_TEAM_DOMAIN oraz to, czy aplikacja Access obejmuje też /api/admin.",
};

/** A Polish message for the admin, whatever went wrong. */
export function errorMessage(e: unknown): string {
  if (e instanceof AdminApiError) return MESSAGES[e.code] ?? `Coś poszło nie tak (${e.code}).`;
  return "Coś poszło nie tak. Spróbuj jeszcze raz.";
}
