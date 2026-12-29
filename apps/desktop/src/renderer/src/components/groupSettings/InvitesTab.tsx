import React, { useEffect, useState } from 'react';
import { Copy, RefreshCw, UserPlus, UserRoundX } from 'lucide-react';
import { getInviteCode, renewInviteCode } from '../../services/invite';
import { copyText } from '../../services/menus/editMenus';
import { useCan } from '../../services/permissions';
import { useChatStore } from '../../stores/useChatStore';
import { useGroupSettings } from '../../stores/useGroupSettingsStore';
import { ConfirmDialog } from '../ConfirmDialog';
import { SettingRow, Switch } from '../ui/SettingRow';
import { changeSettings } from './GeneralTab';

export const InvitesTab: React.FC<{ groupId: string }> = ({ groupId }) => {
  const known = useChatStore((s) => s.groupSnapshots[groupId]?.inviteCode);
  const [asked, setAsked] = useState<string | null>(null);
  const [isRenewing, setIsRenewing] = useState(false);
  const { isJoinPaused } = useGroupSettings(groupId);
  const canManage = useCan(groupId, 'manageGroup');
  const code = known ?? asked;

  useEffect(() => {
    if (!known) void getInviteCode(groupId).then(setAsked);
  }, [groupId, known]);

  return (
    <>
      <div className="space-y-3 rounded-xl border border-line bg-card p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent/20 text-accent-soft">
            <UserPlus className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-white">Davet kodu</h3>
            <p className="text-xs text-fg-mute">Bu kodu yazan herkes gruba katılabilir</p>
          </div>
        </div>
        <p className="select-text break-all rounded-xl bg-ink px-4 py-3 font-mono text-xs text-white">
          {code ?? 'Kod alınamadı, bağlantını kontrol et.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="pill-primary"
            disabled={!code}
            onClick={() => code && void copyText(code, window, 'Davet kodu kopyalandı')}
          >
            <Copy className="h-4 w-4" />
            Kopyala
          </button>
          {canManage && (
            <button
              type="button"
              className="pill-quiet !bg-raised"
              onClick={() => setIsRenewing(true)}
            >
              <RefreshCw className="h-4 w-4" />
              Yenile
            </button>
          )}
        </div>
      </div>
      <SettingRow
        icon={UserRoundX}
        title="Yeni üye alımını durdur"
        hint="Kod aynı kalır ama sen açana kadar kimse katılamaz"
      >
        <Switch
          label="Yeni üye alımını durdur"
          isOn={isJoinPaused}
          isDisabled={!canManage}
          onToggle={() => changeSettings(groupId, { isJoinPaused: !isJoinPaused })}
        />
      </SettingRow>
      {isRenewing && (
        <ConfirmDialog
          title="Davet kodu yenilensin mi?"
          text="Yeni bir kod oluşturulur. Eski kod artık çalışmaz, üyeler etkilenmez."
          action="Kodu yenile"
          onConfirm={async () => (await renewInviteCode(groupId)) !== null}
          onClose={() => setIsRenewing(false)}
        />
      )}
    </>
  );
};
