"use client";

import { Menu } from "@base-ui/react/menu";
import { CaretDown, Check } from "@phosphor-icons/react";
import { Tip } from "@/components/Tip";
import { PICKER_MODELS, pickerModel } from "@/lib/reportModels";

/**
 * The model that writes the next dictation, chosen at the top of the AI
 * Assistant panel. Only accounts staff gave the model picker see it.
 */
export function ModelPicker({ value, onChange }: { value: string; onChange: (model: string) => void }) {
  const current = pickerModel(value) ?? PICKER_MODELS[0];
  const makers = [...new Set(PICKER_MODELS.map((model) => model.maker))];

  return (
    <Menu.Root>
      <Tip label="Model that writes the report">
        <Menu.Trigger
          aria-label={`Report model: ${current.name}. Change`}
          className="mr-1 flex h-8 max-w-[11rem] items-center gap-1.5 rounded-full border border-ink/25 bg-surface pl-3 pr-2 text-[0.85rem] font-bold text-ink transition-colors hover:border-ink/50 data-[popup-open]:border-ink/50"
        >
          <span className="truncate">{current.name}</span>
          <CaretDown weight="bold" className="h-3.5 w-3.5 shrink-0" />
        </Menu.Trigger>
      </Tip>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
          <Menu.Popup className="app-layer w-72 origin-[var(--transform-origin)] rounded-3xl border border-ink/20 bg-surface p-2 shadow-[0_18px_50px_-18px_rgb(15_38_36/0.45)] outline-none">
            <p className="px-3 pb-1.5 pt-1 text-[0.82rem] text-ink-soft">
              Writes your next dictation. Each answer in the chat says which model wrote it.
            </p>
            <Menu.RadioGroup value={current.id} onValueChange={(next: string) => onChange(next)}>
              {makers.map((maker) => (
                <Menu.Group key={maker} className="border-t border-line pt-1.5 first-of-type:border-t-0">
                  <Menu.GroupLabel className="px-3 pb-0.5 pt-1 text-[0.75rem] font-bold uppercase tracking-[0.06em] text-ink-quiet">
                    {maker}
                  </Menu.GroupLabel>
                  {PICKER_MODELS.filter((model) => model.maker === maker).map((model) => (
                    <Menu.RadioItem
                      key={model.id}
                      value={model.id}
                      // One choice and done: the menu closes on it.
                      closeOnClick
                      className="flex cursor-pointer select-none items-center gap-3 rounded-2xl px-3 py-2 outline-none data-[highlighted]:bg-ink/10"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-[0.95rem] font-semibold text-ink">{model.name}</span>
                        <span className="block text-[0.82rem] text-ink-soft">{model.note}</span>
                      </span>
                      <span className="grid h-5 w-5 shrink-0 place-items-center">
                        <Menu.RadioItemIndicator>
                          <Check weight="bold" className="h-4 w-4 text-teal-deep" />
                        </Menu.RadioItemIndicator>
                      </span>
                    </Menu.RadioItem>
                  ))}
                </Menu.Group>
              ))}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
