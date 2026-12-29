import React, { useEffect } from 'react';
import { WsClientEvents } from '@echo/shared';
import { wsService } from '../../services/websocket';
import { useGroupSettingsStore } from '../../stores/useGroupSettingsStore';
import { Avatar } from '../ui/Avatar';

export const BansTab: React.FC<{ groupId: string }> = ({ groupId }) => {
  const bans = useGroupSettingsStore((s) => s.bans[groupId]);
  useEffect(() => {
    wsService.changeGroup(groupId, WsClientEvents.BANS_FETCH, {});
  }, [groupId]);

  return (
    <div className="space-y-2">
      <p className="text-xs text-fg-mute">
        Yasak hesaba konur. Kişi yeni bir hesap açarsa yeni davet kodunu bilmediği sürece giremez.
      </p>
      {bans?.length === 0 && (
        <p className="rounded-xl border border-line bg-card p-4 text-xs text-fg-soft">
          Yasaklı kimse yok.
        </p>
      )}
      {bans?.map(({ userId, displayName, bannedAt }) => (
        <div
          key={userId}
          data-ban={displayName}
          className="flex items-center gap-3 rounded-xl border border-line bg-card px-4 py-3"
        >
          <Avatar id={userId} name={displayName} size={32} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-white">{displayName}</span>
            <span className="block text-xs text-fg-mute">
              {new Date(bannedAt).toLocaleDateString('tr-TR')} tarihinde yasaklandı
            </span>
          </span>
          <button
            type="button"
            className="pill-quiet !bg-raised"
            onClick={() => wsService.changeGroup(groupId, WsClientEvents.BAN_REMOVE, { userId })}
          >
            Yasağı kaldır
          </button>
        </div>
      ))}
    </div>
  );
};
