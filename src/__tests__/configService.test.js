import { DEFAULT_CONFIG, normalizeConfig } from '../services/configService';

describe('normalizeConfig', () => {
  it('returns defaults for empty or invalid input', () => {
    expect(normalizeConfig({})).toEqual(DEFAULT_CONFIG);
  });

  it('normalizes custom project, reply mode, and bounded response days', () => {
    const config = normalizeConfig({
      targetProjectKey: 'ENG',
      rfiProjects: ['ENG', 'MEP'],
      replyMode: 'jira_comment',
      responseDays: '10',
    });

    expect(config.targetProjectKey).toBe('ENG');
    expect(config.rfiProjects).toEqual(['ENG', 'MEP']);
    expect(config.replyMode).toBe('jira_comment');
    expect(config.responseDays).toBe(10);
  });
});
