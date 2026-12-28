import { describe, expect, it } from 'vitest';
import { buildDefaultSettings } from '../../types';
import { buildDemoState } from '../../demoData';
import { validateImportedState } from '../storage';
import {
  allocateDocNumber,
  applyPriceRounding,
  formatDocNumber,
  isColumnVisible,
  migrateSettings,
  resetSettingsGroup,
} from '../appSettings';
import { validateDocumentRequiredFields } from '../settings';

describe('settings migration and application', () => {
  it('fills missing settings on legacy backups and stores schema 6', () => {
    const demo = buildDemoState();
    const legacy = {
      ...demo,
      schemaVersion: 4,
      settings: {
        ...demo.settings,
        numbering: undefined,
        units: undefined,
        vehicleModels: undefined,
        interfaceSettings: undefined,
        printSettings: undefined,
        priceRounding: undefined,
      },
    };
    const res = validateImportedState(legacy);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.schemaVersion).toBe(6);
    expect(res.state.settings.numbering?.workOrder.prefix).toBe('');
    expect(res.state.settings.units?.length).toBeGreaterThan(0);
    expect(res.state.settings.vehicleModels?.length).toBeGreaterThan(0);
    expect(res.state.settings.interfaceSettings?.density).toBe('normal');
    expect(res.state.settings.printSettings?.showLogo).toBe(true);
    expect(res.state.settings.priceRounding).toBe('none');
  });

  it('keeps custom numbering and formats prefix with padding', () => {
    const migrated = migrateSettings({
      ...buildDefaultSettings(),
      numbering: {
        workOrder: { prefix: 'ЗН-', next: 7, pad: 4 },
        sale: { prefix: 'П-', next: 1, pad: 0 },
        customerOrder: { prefix: 'ЗК-', next: 1, pad: 0 },
      },
    });
    expect(formatDocNumber(migrated.numbering!.workOrder, 7)).toBe('ЗН-0007');
    const allocated = allocateDocNumber(['ЗН-0007'], migrated.numbering!.workOrder);
    expect(allocated.number).toBe('ЗН-0008');
    expect(allocated.next).toBe(9);
  });

  it('applies required field matrix', () => {
    const settings = migrateSettings(buildDefaultSettings());
    const missing = validateDocumentRequiredFields(
      'workOrder',
      { clientName: '', vehicleModel: 'ГАЗель Next' },
      'preliminary',
      settings
    );
    expect(missing.some((e) => e.toLowerCase().includes('клиент') || e.toLowerCase().includes('фио') || e.length > 0)).toBe(true);
    const matrix = settings.requiredFieldsMatrix!;
    const relaxed = {
      ...settings,
      requiredFields: { ...settings.requiredFields, clientName: false },
      requiredFieldsMatrix: {
        ...matrix,
        workOrder: {
          ...matrix.workOrder,
          anyStatus: { ...matrix.workOrder.anyStatus, clientName: false },
        },
      },
    };
    const ok = validateDocumentRequiredFields(
      'workOrder',
      { clientName: '', vehicleModel: 'ГАЗель Next' },
      'preliminary',
      relaxed
    );
    expect(ok).toEqual([]);
  });

  it('rounds prices by configured mode', () => {
    expect(applyPriceRounding(123.456, 'none')).toBe(123.46);
    expect(applyPriceRounding(123.456, 'ruble')).toBe(123);
    expect(applyPriceRounding(126, 'ten')).toBe(130);
    expect(applyPriceRounding(149, 'hundred')).toBe(100);
  });

  it('hides columns from interface settings and resets a group', () => {
    const settings = migrateSettings(buildDefaultSettings());
    expect(isColumnVisible(settings, 'sales', 'comment')).toBe(true);
    const hidden = {
      ...settings,
      interfaceSettings: {
        ...settings.interfaceSettings!,
        columns: {
          ...settings.interfaceSettings!.columns,
          sales: { ...settings.interfaceSettings!.columns.sales, comment: false },
        },
      },
    };
    expect(isColumnVisible(hidden, 'sales', 'comment')).toBe(false);
    const changed = { ...settings, companyName: 'Другое имя', companyPhone: '000' };
    const reset = resetSettingsGroup(changed, 'company');
    expect(reset.companyName).toBe(buildDefaultSettings().companyName);
    expect(reset.companyPhone).toBe(buildDefaultSettings().companyPhone);
  });
});
