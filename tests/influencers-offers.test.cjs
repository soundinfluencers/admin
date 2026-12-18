const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const reactQuery = require('@tanstack/react-query');

const root = path.join(__dirname, '..');
const model = 'src/entities/influencers-offers/model';
const widgets = 'src/widgets/influencers-offers/offers-matrix/model';
const offerApi = 'src/entities/influencers-offers/api/influencers-offers.api.ts';

function modules(stubs) {
    const loaded = new Map();
    function load(file) {
        if (Object.hasOwn(stubs, file)) return stubs[file];
        if (loaded.has(file)) return loaded.get(file);
        const module = { exports: {} };
        loaded.set(file, module.exports);
        const { outputText } = ts.transpileModule(readFileSync(path.join(root, file), 'utf8'), {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
        });
        vm.runInThisContext(`(function (require, exports) { ${outputText}\n})`, { filename: file })((id) => {
            if (Object.hasOwn(stubs, id)) return stubs[id];
            if (!id.startsWith('@/') && !id.startsWith('.')) return require(id);
            const resolved = id.startsWith('@/') ? `src/${id.slice(2)}` : path.join(path.dirname(file), id);
            return load(resolved.endsWith('.ts') ? resolved : `${resolved}.ts`);
        }, module.exports);
        return module.exports;
    }
    return load;
}

const filter = { socialMedia: 'instagram', genre: 'edm' };
const header = (offerId, overrides) => ({
    offerId, title: offerId, isPublished: false,
    offerPrice: 0, costPrice: 0, combinedFollowers: 0, createdAt: '2026-01-01', ...overrides,
});
const row = (id, isEligible = true) => ({
    influencerId: `influencer-${id}`, accountId: `account-${id}`, username: id,
    price: 5, followers: 25, pricePerFollower: 0.2, logoUrl: null, isEligible,
});
const link = (offerId, { influencerId, accountId }) => ({ offerId, influencerId, accountId });
const matrix = (overrides) => ({
    offerHeaders: [], accountRows: [], links: [], offersNextCursor: null, accountsNextCursor: null, ...overrides,
});

test('one edit keeps 20 loaded row pages and refreshes totals and a working-copy ID', async () => {
    const rows = Array.from({ length: 200 }, (_, i) => row(String(i)));
    const original = header('original', { title: 'Summer', isPublished: true });
    const working = header('draft', { title: 'Summer', originalOfferId: 'original', costPrice: 10, combinedFollowers: 50 });
    const other = header('other');
    const calls = [];
    const load = modules({
        [offerApi]: {
            async getInfluencersOffersMatrixApi(params, signal) {
                calls.push(params);
                assert.ok(signal instanceof AbortSignal);
                return matrix({
                    offerHeaders: [working, other], accountRows: rows.slice(0, 10),
                    links: [link(working.offerId, rows[0])],
                });
            },
        },
    });
    const { syncOffersCategory, getOfferSelectionKey } = load(`${model}/offers-matrix-cache.ts`);
    const keys = load(`${model}/influencers-offers.query-keys.ts`);
    const client = new reactQuery.QueryClient();
    const key = keys.influencersOffersQueryKeys.matrix(filter);
    const otherKey = keys.influencersOffersQueryKeys.matrix({ ...filter, genre: 'house' });
    const untouched = matrix({ offerHeaders: [header('untouched')] });
    client.setQueryData(otherKey, untouched);
    client.setQueryData(key, matrix({
        offerHeaders: [original, other], accountRows: rows,
        links: [link(original.offerId, rows[0]), link(original.offerId, rows[199]), link(other.offerId, rows[150])],
        offersNextCursor: 'saved-column-cursor', accountsNextCursor: 'saved-row-cursor',
    }));

    await syncOffersCategory(client, filter, {
        offerIds: [original.offerId],
        links: [{ ...link(original.offerId, rows[199]), connected: false }],
    });
    const current = client.getQueryData(key);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].accountsTake, 10);
    assert.equal(current.accountRows.length, 200);
    assert.equal(current.accountsNextCursor, 'saved-row-cursor');
    assert.equal(current.offersNextCursor, 'saved-column-cursor');
    assert.equal(current.offerHeaders[0].offerId, 'draft');
    assert.equal(getOfferSelectionKey(current.offerHeaders[0]), 'original');
    assert.equal(current.offerHeaders[0].costPrice, 10);
    assert.equal(current.offerHeaders[0].combinedFollowers, 50);
    assert.deepEqual(current.links, [link(other.offerId, rows[150]), link(working.offerId, rows[0])]);
    assert.equal(client.getQueryData(otherKey), untouched);
    client.clear();
});

test('publication reloads the loaded category window and keeps the original column selection', async () => {
    const original = header('original', { title: 'Summer', isPublished: true, offerPrice: 100.5 });
    const other = header('other');
    const accounts = [row('a'), row('b')];
    const requests = [];
    const load = modules({
        [offerApi]: {
            async getInfluencersOffersMatrixApi(params) {
                requests.push(params);
                return matrix({
                    offerHeaders: [other, original], accountRows: accounts,
                    links: [link(original.offerId, accounts[1])],
                });
            },
        },
    });
    const { readMatrixWindow, getOfferSelectionKey } = load(`${model}/offers-matrix-cache.ts`);
    const result = await readMatrixWindow(filter, matrix({
        offerHeaders: [header('working', { title: 'Summer', originalOfferId: 'original' }), other],
        accountRows: Array.from({ length: 20 }, (_, i) => row(String(i))),
        links: [link('working', accounts[0])],
    }));
    assert.equal(requests.length, 1);
    assert.equal(requests[0].accountsTake, 20);
    assert.deepEqual(result.offerHeaders.map(getOfferSelectionKey), ['original', 'other']);
    assert.deepEqual(result.links, [link(original.offerId, accounts[1])]);
});

test('link changes run in order, retain individual errors and can replay only a failure', async () => {
    const calls = [];
    let pending = 0;
    let fail = true;
    const load = modules({
        [offerApi]: {
            async updateInfluencersOfferLinkApi({ offerId }) {
                calls.push(offerId);
                assert.equal(++pending, 1);
                await new Promise((resolve) => setImmediate(resolve));
                pending--;
                if (offerId === 'offer-2' && fail) throw new Error('Temporary conflict');
            },
        },
    });
    const { saveOfferLinks } = load('src/features/influencers-offers/update-offer-links/model/use-update-influencers-offer-links-mutation.ts');
    const changes = Array.from({ length: 8 }, (_, i) => ({
        ...link(`offer-${i}`, row('a')), offerKey: `offer-${i}`, connected: true,
        offerTitle: `Offer ${i}`, username: 'a',
    }));
    const result = await saveOfferLinks(changes);
    assert.deepEqual(calls, changes.map(({ offerId }) => offerId));
    assert.equal(result.filter(({ error }) => !error).length, 7);
    assert.equal(result[2].error, 'Temporary conflict');
    fail = false;
    const retried = await saveOfferLinks(result.filter(({ error }) => error).map(({ change }) => change));
    assert.equal(calls.length, 9);
    assert.equal(calls.at(-1), 'offer-2');
    assert.equal(retried[0].error, undefined);
});

test('axis pagination keeps the other cursor, displays cross-page links and retries a failed cursor', async () => {
    const client = new reactQuery.QueryClient();
    const first = row('first');
    const second = row('second');
    let failures = 0;
    let state = {};
    const requests = [];
    const load = modules({
        react: {
            useMemo: (factory) => factory(),
            useState: () => [state, (update) => { state = update(state); }],
            useEffect() {},
        },
        '@tanstack/react-query': {
            ...reactQuery,
            useIsFetching: () => 0,
            useQueryClient: () => client,
            useQuery: ({ queryKey, enabled }) => ({ enabled, data: client.getQueryData(queryKey) }),
        },
        [offerApi]: {
            async getInfluencersOffersMatrixApi(params) {
                requests.push(params);
                if (params.accountsCursor) {
                    if (failures++ === 0) throw new Error('Page failed');
                    return matrix({
                        offerHeaders: [header('left')], accountRows: [second],
                        links: [link('right', second)], offersNextCursor: 'ignore-offers-cursor',
                    });
                }
                return matrix({
                    offerHeaders: [header('right')], accountRows: [first],
                    links: [link('right', first)], accountsNextCursor: 'ignore-accounts-cursor',
                });
            },
        },
    });
    const key = load(`${model}/influencers-offers.query-keys.ts`).influencersOffersQueryKeys.matrix(filter);
    const { useInfluencersOffersQuery } = load('src/pages/influencers-offers-page/model/use-influencers-offers.query.ts');
    client.setQueryData(key, matrix({
        offerHeaders: [header('left')], accountRows: [first],
        accountsNextCursor: 'next-accounts', offersNextCursor: 'next-offers',
    }));
    assert.equal(useInfluencersOffersQuery(filter, false).enabled, false);
    await useInfluencersOffersQuery(filter, true).loadPage('accounts');
    assert.equal(useInfluencersOffersQuery(filter, true).pageErrors.accounts, true);
    assert.deepEqual(client.getQueryData(key).accountRows, [first]);
    await useInfluencersOffersQuery(filter, true).loadPage('offers');
    assert.equal(client.getQueryData(key).accountsNextCursor, 'next-accounts');
    await useInfluencersOffersQuery(filter, true).loadPage('accounts', true);
    assert.equal(useInfluencersOffersQuery(filter, true).pageErrors.accounts, false);
    assert.deepEqual(requests.map(({ offersCursor, accountsCursor }) => offersCursor ?? accountsCursor),
        ['next-accounts', 'next-offers', 'next-accounts']);
    assert.deepEqual(client.getQueryData(key).links, [link('right', first), link('right', second)]);
    assert.equal(client.getQueryData(key).offersNextCursor, null);
    client.clear();
});

test('unavailable accounts can only remove links to active offers', () => {
    const { getAccountLinkChanges } = modules({})(`${widgets}/get-account-link-changes.ts`);
    const account = row('unavailable', false);
    assert.deepEqual(getAccountLinkChanges(account, ['a', 'b', 'c'], ['b']), [
        { ...link('b', account), connected: false },
    ]);
    assert.deepEqual(getAccountLinkChanges(account, ['a', 'b'], []), []);
});

test('offer prices accept a decimal separator and reject invalid or out-of-range values', () => {
    const { parseOfferPrice } = modules({})(`${widgets}/parse-offer-price.ts`);
    assert.equal(parseOfferPrice('100.5'), 100.5);
    assert.equal(parseOfferPrice(' 100,5 '), 100.5);
    assert.equal(parseOfferPrice('0'), 0);
    assert.equal(parseOfferPrice('9007199254740991'), Number.MAX_SAFE_INTEGER);
    for (const value of ['', '100EUR', '2.5,3', '1e4', '-1', 'Infinity', '9007199254740992', '9007199254740991.1']) {
        assert.equal(parseOfferPrice(value), null, value);
    }
});

test('XLSX 404 uses the Blob error text and suppresses the generic interceptor toast', async () => {
    const response = {
        status: 404,
        data: new Blob([JSON.stringify({ message: 'Published offers were not found.' })], { type: 'application/json' }),
    };
    const error = new Error('HTTP 404');
    Object.assign(error, { response, isAxiosError: true });
    const load = modules({
        'src/app/api/http.ts': {
            $api: { async get(url, config) {
                assert.equal(url, '/admin/offers/instagram/xlsx');
                assert.equal(config.responseType, 'blob');
                assert.equal(config.silentError, true);
                throw error;
            } },
        },
    });
    const { exportInfluencersOffersXlsxApi } = load(offerApi);
    const { normalizeApiError } = load('src/app/api/errors/normalize.ts');
    await assert.rejects(exportInfluencersOffersXlsxApi('instagram'), (failure) =>
        normalizeApiError(failure).message === 'Published offers were not found.');
});
