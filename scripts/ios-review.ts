import { sign } from 'node:crypto';

const origin = 'https://api.appstoreconnect.apple.com';
const bundle = 'party.decko.land';

function token() {
  const { ASC_KEY_ID: kid, ASC_ISSUER_ID: iss, ASC_KEY_P8_BASE64: key } = process.env;
  if (!kid || !iss || !key) throw new Error('Missing App Store Connect credentials.');
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const iat = Math.floor(Date.now() / 1000);
  const header = encode({ alg: 'ES256', kid, typ: 'JWT' });
  const payload = encode({ iss, iat, exp: iat + 300, aud: 'appstoreconnect-v1' });
  const data = `${header}.${payload}`;
  const signature = sign('sha256', Buffer.from(data), {
    key: Buffer.from(key, 'base64'),
    dsaEncoding: 'ieee-p1363',
  });
  return `${data}.${signature.toString('base64url')}`;
}

interface Resource {
  id: string;
  type: string;
  attributes: Record<string, string | boolean | null>;
  relationships: Record<string, { data: { type: string; id: string } | null }>;
}
interface Page {
  data: Resource[];
  included?: Resource[];
  links?: { next?: string };
}

// Only GET the selected app. Never follow a pagination link with credentials to another origin.
export async function reviewStatus(
  jwt: string,
  request: (url: URL, options: RequestInit) => Promise<Response> = fetch,
) {
  async function pages(path: string, query: Record<string, string>) {
    const results: Page[] = [];
    let url: URL | null = new URL(`/v1/${path}?${new URLSearchParams(query)}`, origin);
    while (url) {
      if (url.origin !== origin || url.pathname !== `/v1/${path}`) throw new Error('Invalid Apple page link.');
      const response = await request(url, {
        headers: { Authorization: `Bearer ${jwt}` },
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error(`Apple ${path.split('/')[0]}: HTTP ${response.status}`);
      const page = (await response.json()) as Page;
      results.push(page);
      url = page.links?.next ? new URL(page.links.next) : null;
    }
    return results;
  }

  const apps = (await pages('apps', { 'filter[bundleId]': bundle, 'fields[apps]': 'bundleId' })).flatMap((p) => p.data);
  if (apps.length !== 1 || apps[0]?.attributes.bundleId !== bundle) throw new Error('Expected one Deckoland app.');
  const app = apps[0].id;
  const versions = await pages(`apps/${app}/appStoreVersions`, {
    'filter[platform]': 'IOS',
    'fields[appStoreVersions]': 'versionString,appVersionState,appStoreState',
  });
  const builds = await pages('builds', {
    'filter[app]': app,
    include: 'preReleaseVersion,buildBetaDetail,betaAppReviewSubmission',
    'fields[builds]':
      'version,expired,processingState,buildAudienceType,preReleaseVersion,buildBetaDetail,betaAppReviewSubmission',
    'fields[preReleaseVersions]': 'version,platform',
    'fields[buildBetaDetails]': 'internalBuildState,externalBuildState',
    'fields[betaAppReviewSubmissions]': 'betaReviewState,submittedDate',
    sort: '-uploadedDate',
    limit: '100',
  });
  const ios = builds.flatMap(({ data, included = [] }) =>
    data.flatMap(({ attributes: build, relationships }) => {
      function related(type: string) {
        const ref = relationships[type]?.data;
        if (!ref) return;
        const record = included.find((r) => r.type === ref.type && r.id === ref.id);
        if (!record) throw new Error(`Missing Apple relationship: ${type}`);
        return record.attributes;
      }
      const version = related('preReleaseVersion');
      if (version?.platform !== 'IOS') return [];
      const detail = related('buildBetaDetail');
      const review = related('betaAppReviewSubmission');
      return [
        {
          version: version.version,
          build: build.version,
          audience: build.buildAudienceType,
          expired: build.expired,
          processing: build.processingState,
          internal: detail?.internalBuildState,
          external: detail?.externalBuildState,
          review: review?.betaReviewState ?? null,
          submitted: review?.submittedDate ?? null,
        },
      ];
    }),
  );
  return {
    checked: new Date().toISOString(),
    appStore: versions.flatMap((p) =>
      p.data.map(({ attributes }) => ({
        version: attributes.versionString,
        state: attributes.appVersionState ?? attributes.appStoreState,
      })),
    ),
    latest: ios[0] ?? null,
    external: ios.filter((b) => b.audience !== 'INTERNAL_ONLY' || b.review),
  };
}

if (import.meta.main) {
  console.log(JSON.stringify(await reviewStatus(token()), null, 2));
}
