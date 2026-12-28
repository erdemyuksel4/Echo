import React from 'react';
import { useScreenShareStore } from '../../stores/useScreenShareStore';
import { StreamTile } from '../stream/StreamTile';
import { PanelDockStrip } from './PanelDockStrip';

/** The watched stream in a window of its own. */
export const StreamPanel: React.FC = () => {
  const viewing = useScreenShareStore((s) => s.viewingShare);
  const share = useScreenShareStore((s) =>
    s.activeShares.find((active) => active.userId === viewing?.userId),
  );
  if (!viewing || !share) return null;
  return (
    <div className="relative bg-black">
      <StreamTile share={share} isLocal={false} channelId={viewing.channelId} />
      <PanelDockStrip id="stream" />
    </div>
  );
};
