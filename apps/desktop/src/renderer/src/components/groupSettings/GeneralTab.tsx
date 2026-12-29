import React, { useState } from 'react';
import { BellOff, DoorOpen, Hourglass, ImagePlus, MessageSquareHeart, Trash2 } from 'lucide-react';
import {
  GROUP_DESCRIPTION_MAX_LENGTH,
  SLOW_MODE_SECONDS,
  WELCOME_DEFAULT,
  WELCOME_OFF,
  WsClientEvents,
  type Channel,
  type ClientGroupSettingsPayload,
} from '@echo/shared';
import { useCan } from '../../services/permissions';
import { wsService } from '../../services/websocket';
import { openDialog } from '../../stores/useDialogStore';
import { useGroupPhotoStore } from '../../stores/useGroupPhotoStore';
import { useGroupSettings } from '../../stores/useGroupSettingsStore';
import { useMuteStore } from '../../stores/useMuteStore';
import { GroupPhotoDialog } from '../GroupPhotoDialog';
import { Avatar } from '../ui/Avatar';
import { SELECT_CLASS, SettingRow, Switch } from '../ui/SettingRow';

export const changeSettings = (groupId: string, change: ClientGroupSettingsPayload): void =>
  wsService.changeGroup(groupId, WsClientEvents.GROUP_SETTINGS, change);

const slowModeLabel = (seconds: number): string => {
  if (seconds === 0) return 'Kapalı';
  return seconds < 60 ? `${seconds} saniye` : `${seconds / 60} dakika`;
};

const Identity: React.FC<{ groupId: string; groupName: string }> = ({ groupId, groupName }) => {
  const canChangePhoto = useCan(groupId, 'changePhoto');
  const { description } = useGroupSettings(groupId);
  const canEdit = useCan(groupId, 'editGroup');
  const image = useGroupPhotoStore((s) => s.photos[groupId]?.image);
  const [draft, setDraft] = useState({ name: groupName, description });
  const [isChoosingPhoto, setIsChoosingPhoto] = useState(false);
  const name = draft.name.trim();
  const about = draft.description.trim();
  const isChanged = name !== groupName || about !== description;

  return (
    <form
      className="flex flex-wrap items-start gap-5 rounded-xl border border-line bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        changeSettings(groupId, { name, description: about });
      }}
    >
      <div className="flex flex-col items-center gap-3">
        <Avatar id={groupId} name={groupName} size={88} shape="squircle" image={image} isMoving />
        {canChangePhoto && (
          <button type="button" className="pill-quiet" onClick={() => setIsChoosingPhoto(true)}>
            <ImagePlus className="h-4 w-4" />
            Değiştir
          </button>
        )}
      </div>
      <fieldset disabled={!canEdit} className="min-w-[220px] flex-1 space-y-3">
        <label className="block text-xs font-semibold text-fg-soft">
          Grubun adı
          <input
            value={draft.name}
            maxLength={50}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            className="mt-1.5 h-10 w-full rounded-xl bg-ink px-3 text-sm font-normal text-white disabled:opacity-60"
          />
        </label>
        <label className="block text-xs font-semibold text-fg-soft">
          Açıklama
          <textarea
            value={draft.description}
            maxLength={GROUP_DESCRIPTION_MAX_LENGTH}
            rows={2}
            placeholder="Bu grup ne hakkında?"
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            className="mt-1.5 w-full resize-none rounded-xl bg-ink px-3 py-2 text-sm font-normal text-white disabled:opacity-60"
          />
        </label>
        {canEdit && (
          <div className="flex items-center justify-end gap-3">
            <span className="flex-1 text-xs text-fg-mute">
              Ad ve açıklama şifrelenmez, sunucuda durur.
            </span>
            <button type="submit" className="pill-primary" disabled={!isChanged || name.length < 2}>
              Kaydet
            </button>
          </div>
        )}
      </fieldset>
      {isChoosingPhoto && (
        <GroupPhotoDialog
          groupId={groupId}
          groupName={groupName}
          onClose={() => setIsChoosingPhoto(false)}
        />
      )}
    </form>
  );
};

export const GeneralTab: React.FC<{
  groupId: string;
  groupName: string;
  channels: Channel[];
  isOwner: boolean;
}> = ({ groupId, groupName, channels, isOwner }) => {
  const { slowModeSeconds, welcome } = useGroupSettings(groupId);
  const canEdit = useCan(groupId, 'editGroup');
  const isMuted = useMuteStore((s) => s.mutedIds.includes(groupId));
  const toggleMuted = useMuteStore((s) => s.toggleMuted);

  return (
    <>
      <Identity key={groupName} groupId={groupId} groupName={groupName} />
      <section className="space-y-3">
        <h3 className="section-label">Sohbet</h3>
        <SettingRow
          icon={MessageSquareHeart}
          title="Karşılama mesajı"
          hint="Yeni katılanın adı bu kanalda duyurulur"
        >
          <select
            aria-label="Karşılama mesajı"
            value={welcome}
            disabled={!canEdit}
            onChange={(e) => changeSettings(groupId, { welcome: e.target.value })}
            className={SELECT_CLASS}
          >
            <option value={WELCOME_DEFAULT}>Varsayılan (genel)</option>
            {channels
              .filter((c) => c.type === 'text')
              .map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
            <option value={WELCOME_OFF}>Kapalı</option>
          </select>
        </SettingRow>
        <SettingRow
          icon={Hourglass}
          title="Yavaş mod"
          hint="Herkes iki mesaj arasında bu kadar bekler. Mesajları yönetenler beklemez"
        >
          <select
            aria-label="Yavaş mod"
            value={slowModeSeconds}
            disabled={!canEdit}
            onChange={(e) => changeSettings(groupId, { slowModeSeconds: Number(e.target.value) })}
            className={SELECT_CLASS}
          >
            {SLOW_MODE_SECONDS.map((seconds) => (
              <option key={seconds} value={seconds}>
                {slowModeLabel(seconds)}
              </option>
            ))}
          </select>
        </SettingRow>
      </section>
      <section className="space-y-3">
        <h3 className="section-label">Yalnızca sana özel</h3>
        <SettingRow
          icon={BellOff}
          title="Bildirimleri sustur"
          hint="Bu gruptan sana ses ve bildirim gelmez"
        >
          <Switch
            label="Bildirimleri sustur"
            isOn={isMuted}
            onToggle={() => toggleMuted(groupId)}
          />
        </SettingRow>
        <SettingRow
          icon={isOwner ? Trash2 : DoorOpen}
          title={isOwner ? 'Grubu sil' : 'Gruptan ayrıl'}
          hint={
            isOwner
              ? 'Kanallar ve mesajlar herkes için silinir, geri alınamaz'
              : 'Geri dönmek için yeni bir davet gerekir'
          }
        >
          <button
            type="button"
            className="pill shrink-0 bg-rose-600 text-white hover:bg-rose-500"
            onClick={() => openDialog({ type: 'leaveGroup', groupId, groupName, isOwner })}
          >
            {isOwner ? 'Grubu sil' : 'Ayrıl'}
          </button>
        </SettingRow>
      </section>
    </>
  );
};
