"use client";

import type { Settings, SettingControl } from "@/lib/pipeline/types";
import { SETTING_GROUPS, getSetting, setSetting } from "@/lib/pipeline/settings";

interface SettingsPanelProps {
  settings: Settings;
  onChange: (next: Settings) => void;
  disabled?: boolean;
}

/**
 * Renders the settings panel from the declarative SETTING_GROUPS description.
 * Each control is a slider (default) or a select, chosen by `control.kind`, so
 * Phase 2 adds a section — or a new dropdown — by appending to SETTING_GROUPS,
 * with no changes here.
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
          {group.controls.map((control) => (
            <Control
              key={control.path}
              control={control}
              settings={settings}
              onChange={onChange}
              disabled={disabled}
            />
          ))}
        </section>
      ))}
    </div>
  );
}

function Control({
  control,
  settings,
  onChange,
  disabled,
}: {
  control: SettingControl;
  settings: Settings;
  onChange: (next: Settings) => void;
  disabled?: boolean;
}) {
  const value = getSetting(settings, control.path);

  if (control.kind === "select") {
    return (
      <div className="control">
        <label className="control__label" htmlFor={control.path}>
          <span>{control.label}</span>
        </label>
        <select
          id={control.path}
          className="control__select"
          value={String(value)}
          disabled={disabled}
          onChange={(e) => onChange(setSetting(settings, control.path, e.target.value))}
        >
          {control.options?.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {control.hint && <p className="control__hint">{control.hint}</p>}
      </div>
    );
  }

  return (
    <div className="control">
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
        value={Number(value)}
        disabled={disabled}
        onChange={(e) =>
          onChange(setSetting(settings, control.path, Number(e.target.value)))
        }
      />
      {control.hint && <p className="control__hint">{control.hint}</p>}
    </div>
  );
}
