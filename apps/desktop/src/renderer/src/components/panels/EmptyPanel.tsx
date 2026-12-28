import React from 'react';
import { PANEL_WINDOWS, type PanelId } from '@echo/shared';
import { PanelDockStrip } from './PanelDockStrip';

/** Shown in a detached window while there is nothing selected for it. */
export const EmptyPanel: React.FC<{ id: PanelId; text: string }> = ({ id, text }) => (
  <div className="panel relative flex flex-col">
    <div className="panel-header">
      <h1 className="panel-title">{PANEL_WINDOWS[id].title}</h1>
    </div>
    <PanelDockStrip id={id} />
    <p className="m-auto p-6 text-center text-xs text-fg-mute">{text}</p>
  </div>
);
