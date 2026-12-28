import React from 'react';
import { lookOf } from '../../services/nameStyles';
import { useNameStyleStore } from '../../stores/useNameStyleStore';

interface Props extends React.HTMLAttributes<HTMLSpanElement> {
  userId: string;
}

/** Somebody's name in the color and font they have chosen. */
export const UserName: React.FC<Props> = ({ userId, style, ...props }) => {
  const chosen = useNameStyleStore((s) => s.styles[userId]);
  return <span {...props} data-user-name style={{ ...lookOf(userId, chosen), ...style }} />;
};
