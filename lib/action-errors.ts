import { dictionaries, type TranslationKey } from "@/lib/i18n"

const KNOWN_ERRORS: TranslationKey[] = ["roomExistsError", "floorFullError", "invalidRoomFloorError"]

// Server Actions return their errors in English. Show the translated version
// of the ones a landlord can act on, and a general message for the rest.
export function actionErrorText(error: string, t: (key: TranslationKey) => string): string {
  const key = KNOWN_ERRORS.find((k) => dictionaries.en[k] === error)
  return t(key ?? "actionFailedError")
}
