import { expect, test } from 'bun:test';
import { reviewStatus } from '../../scripts/ios-review';

test('an internal upload does not hide a separate external review or imply App Store approval', async () => {
  const page = (build: string, internal: boolean) => ({
    data: [
      {
        attributes: { version: build, buildAudienceType: internal ? 'INTERNAL_ONLY' : 'APP_STORE_ELIGIBLE' },
        relationships: {
          preReleaseVersion: { data: { type: 'preReleaseVersions', id: 'v' } },
          buildBetaDetail: { data: { type: 'buildBetaDetails', id: 'detail' } },
          betaAppReviewSubmission: { data: internal ? null : { type: 'betaAppReviewSubmissions', id: 'review' } },
        },
      },
    ],
    included: [
      { type: 'preReleaseVersions', id: 'v', attributes: { version: '1.0', platform: 'IOS' } },
      {
        type: 'buildBetaDetails',
        id: 'detail',
        attributes: { externalBuildState: internal ? 'NOT_APPLICABLE' : 'IN_BETA_TESTING' },
      },
      { type: 'betaAppReviewSubmissions', id: 'review', attributes: { betaReviewState: 'APPROVED' } },
    ],
  });
  const replies = [
    { data: [{ id: '42', attributes: { bundleId: 'party.decko.land' } }] },
    { data: [{ attributes: { versionString: '1.0', appVersionState: 'PREPARE_FOR_SUBMISSION' } }] },
    { ...page('9', true), links: { next: 'https://api.appstoreconnect.apple.com/v1/builds?cursor=test' } },
    page('2', false),
  ];
  const result = await reviewStatus('mock', async (url: URL, options: RequestInit) => {
    expect(url.origin).toBe('https://api.appstoreconnect.apple.com');
    expect(options.method ?? 'GET').toBe('GET');
    expect(options.redirect).toBe('error');
    return Response.json(replies.shift());
  });
  expect(result.appStore).toEqual([{ version: '1.0', state: 'PREPARE_FOR_SUBMISSION' }]);
  expect(result.latest).toMatchObject({ build: '9', review: null });
  expect(result.external).toHaveLength(1);
  expect(result.external[0]).toMatchObject({ build: '2', review: 'APPROVED', external: 'IN_BETA_TESTING' });
});

test('review reads never forward credentials to a foreign pagination link', async () => {
  let calls = 0;
  await expect(
    reviewStatus('mock', async () => {
      calls++;
      return Response.json({ data: [], links: { next: 'https://other.test/v1/apps' } });
    }),
  ).rejects.toThrow('Invalid Apple page link');
  expect(calls).toBe(1);
});
