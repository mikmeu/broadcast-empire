// The subjects of investigative reports (0.25.0, #703), made up after lore.md. They are never drawn, so no random number
// moves: the list is walked by the day the report begins.

export const INVESTIGATION_TOPICS: readonly string[] = [
  'The railway companies and the lost millions',
  'What NERA never audited',
  'The seven-animal burger: who signed it off',
  'Fuel taxes and the cultural visits to Sants-de-Inez',
  'The reform package that reformed nothing',
  'Where the airport money went',
  'The committee that investigated the committee',
  'Who paid for the bus timetables',
  'The ticket price of a mountain view',
  'A merger nobody asked for',
  'The billing department of Ipsum & Ipsum',
  'The disappointment surcharge at AirportFoodst',
];

/** The subject for a report begun on a day: the list is walked by the day, skipping subjects that are in use. */
export function investigationTopic(day: number, inUse: readonly string[]): string {
  for (let i = 0; i < INVESTIGATION_TOPICS.length; i++) {
    const topic = INVESTIGATION_TOPICS[(day + i) % INVESTIGATION_TOPICS.length]!;
    if (!inUse.includes(topic)) return topic;
  }
  return INVESTIGATION_TOPICS[day % INVESTIGATION_TOPICS.length]!;
}
