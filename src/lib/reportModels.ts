// The models a doctor with the model picker can choose between on the report
// screen, to compare how each writes their reports. Safe to load in the browser.

export type PickerModel = {
  id: string;
  name: string;
  maker: "Anthropic" | "OpenAI";
  /** One line on what it is, shown under the name. */
  note: string;
};

export const PICKER_MODELS: PickerModel[] = [
  { id: "claude-opus-5-5", name: "Claude Opus 5.5", maker: "Anthropic", note: "Radmatic's default, most careful" },
  { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", maker: "Anthropic", note: "About half the cost of Opus" },
  { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", maker: "Anthropic", note: "Cheapest Claude" },
  { id: "gpt-6-sol", name: "GPT-6 Sol", maker: "OpenAI", note: "ChatGPT's main model" },
  { id: "gpt-6-luna", name: "GPT-6 Luna", maker: "OpenAI", note: "Cheapest GPT" },
];

export const DEFAULT_PICKER_MODEL = PICKER_MODELS[0].id;

export const pickerModel = (id: unknown) => PICKER_MODELS.find((model) => model.id === id) ?? null;
