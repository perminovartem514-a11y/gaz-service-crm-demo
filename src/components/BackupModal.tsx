import { SettingsIconButton, SettingsInput } from './SettingsControls';
import React, { useRef, useState } from 'react';
import { CrmState } from '../types';
import { useConfirm } from './ConfirmDialog';
import { exportBackupJson, parseAndValidateBackupJson } from '../logic/storage';

interface BackupModalProps {
  open: boolean;
  state: CrmState;
  onClose: () => void;
  onRestore: (state: CrmState) => void;
  onResetDemo: () => void;
}

export const BackupModal: React.FC<BackupModalProps> = ({
  open,
  state,
  onClose,
  onRestore,
  onResetDemo,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const { confirm, trackUndo } = useConfirm();

  if (!open) return null;

  const handleDownload = () => {
    const json = exportBackupJson(state);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gaz-service-crm-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = parseAndValidateBackupJson(text);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const ok = await confirm({
        kind: 'action',
        title: 'Восстановить базу «' + (res.state.settings.companyName || 'ГАЗ-Сервис') + '» из резервной копии?',
        description: 'Текущие данные CRM будут заменены данными из файла. Заказ-нарядов в копии: ' + res.state.workOrders.length + ', товаров: ' + res.state.warehouse.length + '.',
        confirmLabel: 'Восстановить',
      });
      if (!ok) return;
      trackUndo('База CRM восстановлена из резервной копии JSON');
      onRestore(res.state);
      onClose();
    } catch {
      setError('Не удалось прочитать файл.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card settings-controls"
        style={{ maxWidth: 500 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Данные и резервное копирование"
      >
        <div className="modal-header">
          <h2>Данные и резервное копирование</h2>
          <SettingsIconButton icon="close" label="Закрыть" onClick={onClose} />
        </div>

        <div className="modal-form">
          <div className="info-callout" style={{ marginTop: 0 }}>
            Все изменения сохраняются локально на вашем устройстве в <b>localStorage</b> и работают без интернета.
            Вы можете в любой момент выгрузить копию в JSON или восстановить базу из файла.
          </div>

          <div className="backup-stats">
            <span>Нарядов: <b>{state.workOrders.length}</b></span>
            <span>Склад: <b>{state.warehouse.length}</b></span>
            <span>Услуг: <b>{state.services.length}</b></span>
            <span>Клиентов: <b>{state.clients.length}</b></span>
          </div>

          <div className="backup-actions">
            <button type="button" className="btn-primary" onClick={handleDownload}>
              Скачать бэкап (JSON)
            </button>

            <SettingsInput
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
            <button
              type="button"
              className="btn-outline"
              onClick={() => fileRef.current?.click()}
            >
              Восстановить из JSON
            </button>
          </div>

          {error && <div className="error-banner">{error}</div>}

          <div className="backup-reset-box">
            <button
              type="button"
              className="btn-danger-outline"
              data-delete-action="BackupModal"
              onClick={async () => {
                const ok = await confirm({
                  title: 'Сбросить все данные «' + (state.settings.companyName || 'ГАЗ-Сервис') + '»?',
                  description: 'Все текущие записи, заказ-наряды, товары, контрагенты и настройки будут заменены исходным демо-набором. Перед сбросом можно скачать резервную копию.',
                  confirmLabel: 'Сбросить данные',
                });
                if (!ok) return;
                trackUndo('Удалено: все изменения, демо-данные восстановлены');
                onResetDemo();
                onClose();
              }}
            >
              Сбросить демо-данные к исходным
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
