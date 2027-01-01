import { SETTINGS_TABS, SETTINGS_FIELDS, LEGACY_NOT_MIGRATED, findSettingField } from './settings-schema.js';

export { SETTINGS_TABS, SETTINGS_FIELDS, LEGACY_NOT_MIGRATED, findSettingField };

export function getSettingsSchema() {
  return { ok: true, tabs: SETTINGS_TABS, legacyNotMigrated: LEGACY_NOT_MIGRATED };
}


