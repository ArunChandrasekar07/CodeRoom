export type LanguageId = "javascript" | "typescript" | "python" | "java" | "cpp";

export interface Language {
  id: LanguageId;
  label: string;
  monaco: string;
}

export const LANGUAGES: Language[] = [
  { id: "javascript", label: "JavaScript", monaco: "javascript" },
  { id: "typescript", label: "TypeScript", monaco: "typescript" },
  { id: "python", label: "Python", monaco: "python" },
  { id: "java", label: "Java", monaco: "java" },
  { id: "cpp", label: "C++", monaco: "cpp" },
];

export const getLanguage = (id: string): Language => LANGUAGES.find((l) => l.id === id) ?? LANGUAGES[0];
export const isLanguageId = (id: unknown): id is LanguageId => LANGUAGES.some((l) => l.id === id);
