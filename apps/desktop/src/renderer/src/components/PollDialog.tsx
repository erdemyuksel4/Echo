import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import {
  POLL_ANSWER_MAX_LENGTH,
  POLL_HOURS,
  POLL_MAX_ANSWERS,
  POLL_MIN_ANSWERS,
  POLL_QUESTION_MAX_LENGTH,
  PollDraftSchema,
} from '@echo/shared';
import { formatPollLength } from '../services/pollTime';
import { wsService } from '../services/websocket';
import { DialogFrame } from './ChannelDialogs';

const FIELD = 'h-10 w-full rounded-xl bg-ink px-3 text-sm font-normal text-white';

export const PollDialog: React.FC<{ channelId: string; onClose: () => void }> = ({
  channelId,
  onClose,
}) => {
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState(['', '']);
  const [hours, setHours] = useState<number>(24);
  const [isMultiple, setIsMultiple] = useState(false);
  const draft = PollDraftSchema.safeParse({
    question,
    answers: answers.filter((answer) => answer.trim()),
    hours,
    isMultiple,
  });

  return (
    <DialogFrame title="Anket oluştur" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.success) return;
          wsService.sendPoll(channelId, draft.data);
          onClose();
        }}
      >
        <label className="block text-xs font-semibold text-fg-soft">
          Soru
          <input
            autoFocus
            value={question}
            maxLength={POLL_QUESTION_MAX_LENGTH}
            placeholder="Ne sormak istiyorsun?"
            onChange={(e) => setQuestion(e.target.value)}
            className={`${FIELD} mt-1.5`}
          />
        </label>
        <fieldset>
          <legend className="mb-1.5 text-xs font-semibold text-fg-soft">Seçenekler</legend>
          <div className="max-h-[240px] space-y-2 overflow-y-auto">
            {answers.map((answer, index) => (
              <div key={index} className="flex items-center gap-2">
                <input
                  value={answer}
                  maxLength={POLL_ANSWER_MAX_LENGTH}
                  aria-label={`${index + 1}. seçenek`}
                  placeholder={`${index + 1}. seçenek`}
                  onChange={(e) =>
                    setAnswers(answers.map((a, i) => (i === index ? e.target.value : a)))
                  }
                  className={FIELD}
                />
                {answers.length > POLL_MIN_ANSWERS && (
                  <button
                    type="button"
                    className="icon-button shrink-0"
                    aria-label={`${index + 1}. seçeneği kaldır`}
                    onClick={() => setAnswers(answers.filter((_, i) => i !== index))}
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
          {answers.length < POLL_MAX_ANSWERS && (
            <button
              type="button"
              className="pill-quiet mt-2"
              onClick={() => setAnswers([...answers, ''])}
            >
              <Plus className="h-4 w-4" />
              Seçenek ekle
            </button>
          )}
        </fieldset>
        <label className="flex items-center justify-between text-xs font-semibold text-fg-soft">
          Süre
          <select
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
            className="h-10 rounded-xl bg-ink px-3 text-sm font-normal text-white"
          >
            {POLL_HOURS.map((value) => (
              <option key={value} value={value}>
                {formatPollLength(value)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center justify-between text-xs font-semibold text-fg-soft">
          Birden fazla seçenek seçilebilsin
          <input
            type="checkbox"
            checked={isMultiple}
            onChange={(e) => setIsMultiple(e.target.checked)}
            className="h-5 w-5 accent-accent"
          />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className="pill-quiet" onClick={onClose}>
            Vazgeç
          </button>
          <button type="submit" className="pill-primary" disabled={!draft.success}>
            Paylaş
          </button>
        </div>
      </form>
    </DialogFrame>
  );
};
