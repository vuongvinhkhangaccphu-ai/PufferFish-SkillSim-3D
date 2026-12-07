import vi from "./vi.json";
import en from "./en.json";
import { useStudioStore } from "@/stores/useStudioStore";

export type Language = "vi" | "en";

const dictionaries = { vi, en } as const;

type NestedRecord = { [key: string]: string | NestedRecord };

function lookup(dict: NestedRecord, key: string): string {
  const parts = key.split(".");
  let current: string | NestedRecord | undefined = dict;
  for (const part of parts) {
    if (typeof current === "object" && current !== null && part in current) {
      current = current[part];
    } else {
      return key;
    }
  }
  return typeof current === "string" ? current : key;
}

export function useI18n() {
  const language = useStudioStore((s) => s.language);
  const dict = dictionaries[language] as NestedRecord;
  return {
    language,
    t: (key: string) => lookup(dict, key),
  };
}
