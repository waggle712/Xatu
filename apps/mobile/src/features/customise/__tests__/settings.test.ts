import { fromDraft } from '../SettingsEditor';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-router', () => ({ router: {} }));
jest.mock('../../../components/varor', () => ({}));
jest.mock('../../../components/Toast', () => ({ toast: jest.fn() }));
jest.mock('../../../components/Rows', () => ({}));
jest.mock('../../catalog/parts', () => ({}));
jest.mock('../parts', () => ({}));
jest.mock('../api', () => ({}));

type Draft = Parameters<typeof fromDraft>[0];
const draft = (over: Partial<Draft> = {}): Draft => ({
  enabled: true,
  description: ' ',
  options: [
    {
      id: 'c',
      kind: 'colour',
      label: null,
      required: true,
      choices: [{ id: 'g', label: ' Gold ', extra: '50' }],
    },
  ],
  hasText: true,
  text: { label: '', maxLength: 20, required: false, extra: '' },
  photo: 'optional',
  allowNote: true,
  fee: '10.50',
  minDays: 3,
  maxDays: 6,
  restrictions: '',
  ...over,
});

describe('fromDraft', () => {
  it('turns rupees into paise and empty boxes into nothing', () => {
    const r = fromDraft(draft());
    expect(r).toMatchObject({
      settings: {
        description: null,
        restrictions: null,
        feePaise: 1_050,
        options: [{ choices: [{ label: 'Gold', extraPaise: 5_000 }] }],
        text: { label: null, extraPaise: 0 },
      },
    });
  });

  it('names the problem the maker has to fix', () => {
    const option = draft().options[0]!;
    expect(fromDraft(draft({ fee: 'ten' }))).toEqual({ problem: 'money' });
    expect(fromDraft(draft({ minDays: 7 }))).toEqual({ problem: 'days' });
    expect(fromDraft(draft({ options: [{ ...option, kind: 'other' }] }))).toEqual({
      problem: 'option',
    });
    expect(
      fromDraft(draft({ options: [{ ...option, choices: [{ id: 'g', label: '', extra: '' }] }] })),
    ).toEqual({ problem: 'option' });
    expect(
      fromDraft(draft({ options: [], hasText: false, photo: 'off', allowNote: false })),
    ).toEqual({ problem: 'nothing' });
  });
});
