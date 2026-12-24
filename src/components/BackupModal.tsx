import React, { useRef, useState } from 'react';
import { CrmState } from '../types';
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
  const [confirmReset, setConfirmReset] = useState(false);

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
        className="modal-card"
        style={{ maxWidth: 500 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Данные и резервное копирование"
      >
        <div className="modal-header">
          <h2>Данные и резервное копирование</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Закрыть">
            ✕
          </button>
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

            <input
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
            {!confirmReset ? (
              <button
                type="button"
                className="btn-danger-outline"
                onClick={() => setConfirmReset(true)}
              >
                Сбросить демо-данные к исходным
              </button>
            ) : (
              <div className="confirm-inline">
                <span>Сбросить все правки и вернуть стартовый демо-набор?</span>
                <button
                  type="button"
                  className="btn-danger btn-sm"
                  onClick={() => {
                    onResetDemo();
                    setConfirmReset(false);
                    onClose();
                  }}
                >
                  Да, сбросить
                </button>
                <button
                  type="button"
                  className="btn-outline btn-sm"
                  onClick={() => setConfirmReset(false)}
                >
                  Отмена
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
