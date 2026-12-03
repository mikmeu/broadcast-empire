// What an event hall has for its audience (0.24.0, #538): the line the Events window and the room panel share.

import { GRADE_NAMES, needsLine, reviewGrade, shortLine, type ReviewGrade } from '../sim/eventReview';
import type { EventReview } from '../sim/state';
import { Tag } from './components';

/** The tone of a review's tag: nothing special for a mixed one. */
export const gradeTone = (grade: ReviewGrade) => (grade === 'good' ? 'good' : grade === 'poor' ? 'warning' : undefined);

/** “Bars 1/2 · Food stalls 0/2 · Toilets on this floor 4/4”, and the review to expect, with what is short. */
export function ReviewLine({ review, expect = true }: { review: EventReview; expect?: boolean }) {
  const grade = reviewGrade(review);
  const lacking = shortLine(review.needs);
  return (
    <div className="stack-sm small">
      <div className="row muted">
        <span>{needsLine(review.needs)}</span>
      </div>
      <div className="row muted">
        <Tag tone={gradeTone(grade)}>{GRADE_NAMES[grade]}{expect ? ' to expect' : ''}</Tag>
        {lacking && <span>Short of {lacking}.</span>}
      </div>
    </div>
  );
}
