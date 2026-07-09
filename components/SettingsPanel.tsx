"use client";

import type { Settings } from "@/lib/pipeline/types";
import { SETTING_GROUPS, getSetting, setSetting } from "@/lib/pipeline/settings";

interface SettingsPanelProps {
  settings: Settings;
  onChange: (next: Settings) => void;
  disabled?: boolean;
}

/**
 * Renders the settings panel from the declarative SETTING_GROUPS description.
 * Phase 2 adds a section by appending a group there — no changes here.
 */
export default function SettingsPanel({
  settings,
  onChange,
  disabled,
}: SettingsPanelProps) {
  return (
    <div className="panel">
      {SETTING_GROUPS.map((group) => (
        <section key={group.id} className="panel__group">
          <h3 className="panel__title">{group.title}</h3>
          {group.controls.map((control) => {
            const value = getSetting(settings, control.path);
            return (
              <div key={control.path} className="control">
                <label className="control__label" htmlFor={control.path}>
                  <span>{control.label}</span>
                  <output>{value}</output>
                </label>
                <input
                  id={control.path}
                  type="range"
                  min={control.min}
                  max={control.max}
                  step={control.step}
                  value={value}
                  disabled={disabled}
                  onChange={(e) =>
                    onChange(setSetting(settings, control.path, Number(e.target.value)))
                  }
                />
                {control.hint && <p className="control__hint">{control.hint}</p>}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
