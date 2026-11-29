import { describe, expect, it } from 'vitest';
import { parseAssignee } from './tasks';

const people = [
  { id: 'u1', name: 'Gorakh Chavan', kind: 'TEAM' as const },
  { id: 'c1', name: 'Rahul Shah', kind: 'CLIENT' as const },
  { id: 'c2', name: 'Riya Sen', kind: 'CLIENT' as const },
];

describe('quick-add @name', () => {
  it('assigns by the start of a first or last name, and strips it from the title', () => {
    expect(parseAssignee('Send brand assets @rahul', people)).toEqual({ title: 'Send brand assets', who: people[1] });
    expect(parseAssignee('Review copy @chav', people)).toEqual({ title: 'Review copy', who: people[0] });
    expect(parseAssignee('Logo @RahulS', people).who?.id).toBe('c1');
  });
  it('leaves the title alone when nobody or more than one person matches', () => {
    expect(parseAssignee('Email @r', people)).toEqual({ title: 'Email @r', who: null }); // Rahul and Riya
    expect(parseAssignee('Ping @nobody', people)).toEqual({ title: 'Ping @nobody', who: null });
    expect(parseAssignee('mail me at x@y.com', people)).toEqual({ title: 'mail me at x@y.com', who: null });
  });
});
