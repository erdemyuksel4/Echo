import React, { useState } from 'react';
import { Music } from 'lucide-react';
import { useProfileStore } from '../../stores/useProfileStore';
import { MovingPicture } from './MovingPicture';
import { colorFor, textColorOn } from './colors';

interface AvatarProps {
  id: string;
  name: string;
  /** Overrides the color derived from the id. */
  color?: string | null;
  size?: number;
  shape?: 'circle' | 'squircle';
  /** Set for people in a voice room: plays their GIF while they talk, then pauses it. */
  isSpeaking?: boolean;
  isBot?: boolean;
  className?: string;
  /** Base64 WebP picture shown instead of the letter. */
  image?: string;
  /** Replaces the person's own picture; null shows the letter. */
  imageUrl?: string | null;
  /** Plays a GIF all the time instead of only under the pointer or while talking. */
  isMoving?: boolean;
}

export const Avatar: React.FC<AvatarProps> = ({
  id,
  name,
  color,
  size = 32,
  shape = 'circle',
  isSpeaking,
  isBot = false,
  className = '',
  image,
  imageUrl,
  isMoving = false,
}) => {
  const [isHovered, setIsHovered] = useState(false);
  const profile = useProfileStore((s) => (shape === 'circle' ? s.profiles[id] : undefined));
  const still = image ? `data:image/webp;base64,${image}` : profile?.avatarUrl;
  const source = imageUrl === undefined ? still : imageUrl;
  const isPlaying = isMoving || isHovered || isSpeaking === true;
  // Paused pictures only stay in voice rooms; everywhere else the still picture comes back.
  const gif =
    imageUrl === undefined && !image && (isPlaying || isSpeaking !== undefined)
      ? profile?.movingAvatarUrl
      : null;
  const background = color || colorFor(id);
  return (
    <div
      aria-hidden="true"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`flex shrink-0 select-none items-center justify-center overflow-hidden font-semibold ${
        isSpeaking ? 'ring-[3px] ring-emerald-400' : ''
      } ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.42),
        borderRadius: shape === 'circle' && !isBot ? '50%' : Math.round(size * 0.32),
        backgroundColor: background,
        color: textColorOn(background),
      }}
    >
      {isBot ? (
        <Music size={Math.round(size * 0.5)} />
      ) : source ? (
        <span className="relative h-full w-full">
          <img src={source} alt="" draggable={false} className="h-full w-full object-cover" />
          {gif && <MovingPicture url={gif} isPlaying={isPlaying} />}
        </span>
      ) : (
        name.charAt(0).toUpperCase()
      )}
    </div>
  );
};
