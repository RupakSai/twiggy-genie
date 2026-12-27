import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

test('delivery, discovery, vegetarian mode, Genie and checkout share one cart', async ({ page, isMobile, context }) => {
  const errors: string[] = [];
  const screenshots = process.env.TWIGGY_SCREENSHOTS;
  const capture = async (screen: string) => {
    if (!screenshots) return;
    await mkdir(screenshots, { recursive: true });
    await page.screenshot({ path: `${screenshots}/${isMobile ? 'mobile' : 'desktop'}-${screen}.png`, animations: 'disabled' });
  };
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && /hydration|validateDOMNesting|each child in a list/i.test(message.text())) errors.push(message.text());
  });
  if (isMobile) await context.grantPermissions(['geolocation']);
  else await page.addInitScript(() => {
    Object.defineProperty(navigator.permissions, 'query', { value: async () => ({ state: 'denied' }) });
  });
  if (isMobile) await context.setGeolocation({ latitude: 17.38923, longitude: 78.48036, accuracy: 70 });

  const email = `browser-${randomUUID()}@example.test`;
  const password = 'local-test-password';
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Good food. Close by.' })).toBeVisible();
  await page.getByRole('banner').getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: /New to Twiggy/ }).click();
  await page.getByLabel('Name', { exact: true }).fill('Browser Tester');
  await page.getByLabel('City', { exact: true }).selectOption('Hyderabad');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  const location = page.getByRole('dialog', { name: 'Delivery location' });
  await expect(location).toBeVisible();
  await capture('location');
  await location.getByRole('button', { name: /Use my current location/ }).click();
  await expect(location.getByRole('status')).toContainText(isMobile ? 'Device location set' : 'permission is blocked');
  await location.getByLabel('Delivery address').fill('Abids, test building');
  if (isMobile) await location.getByRole('button', { name: 'Confirm this pin' }).click();
  else {
    await location.getByText('Add a map pin (optional)').click();
    await location.getByLabel('Latitude').fill('17.38923');
    await location.getByLabel('Longitude').fill('78.48036');
  }
  await location.getByRole('button', { name: 'Use this address' }).click();
  await expect(page.getByRole('button', { name: /Deliver to Hyderabad, Abids/ })).toBeVisible();
  const find = page.getByRole('textbox', { name: 'Search restaurants or dishes' });
  await expect(page.getByRole('heading', { name: 'Nearby restaurants' })).toBeVisible();
  await expect(page.locator('.restaurant').first()).toBeVisible();
  await expect.poll(() => page.locator('.restaurant-photo img').first().evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await capture('discover');
  await capture('floating');
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const filters = page.getByRole('dialog', { name: 'Discovery filters' });
  await filters.getByLabel('Sort restaurants').selectOption('distance');
  await capture('filters');
  await filters.getByRole('button', { name: 'Show results' }).click();
  await page.getByRole('button', { name: 'South Indian', exact: true }).click();
  await expect(page.locator('.restaurant').first()).toContainText('South Indian');
  await capture('category');
  await find.fill('dosa');
  await page.getByRole('button', { name: /Tiffin Hub 10/ }).click();
  const add = page.locator('.menu-list').getByRole('button', { name: /^Add .*Dosa/ }).first();
  await expect(add).toBeEnabled();
  await page.getByRole('textbox', { name: 'Search this menu' }).fill('dosa');
  await expect.poll(() => page.locator('.dish-thumb img').first().evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await capture('menu');
  await add.click();
  await expect(page.getByRole('status')).toContainText('Added to your cart.');

  await page.goBack();
  await expect(find).toHaveValue('dosa');
  await page.getByRole('button', { name: 'All cuisines', exact: true }).click();
  await find.fill('');

  const veggie = page.getByRole('button', { name: 'Vegetarian mode', exact: true });
  await veggie.click();
  await page.getByRole('button', { name: /Vegetarian dishes/ }).click();
  await expect(page.locator('.shell')).toHaveAttribute('data-theme', 'green');
  await expect(page.locator('.restaurant').first()).toBeVisible();
  await capture('vegetarian');
  await page.reload();
  await expect(page.locator('.shell')).toHaveAttribute('data-theme', 'green');
  async function verifySizes() {
    const original = page.viewportSize();
    for (const [width, height] of [[320, 660], [390, 844], [430, 932], [768, 1024], [1280, 800], [1440, 960]]) {
      await page.setViewportSize({ width, height });
      const layout = await page.evaluate(() => {
        const nav = document.querySelector('nav')!.getBoundingClientRect();
        const hero = document.querySelector('.discovery-hero')!.getBoundingClientRect();
        const screen = window.innerWidth;
        return document.documentElement.scrollWidth <= screen && nav.right <= screen + 1 && hero.right <= screen + 1;
      });
      expect(layout, `layout at ${width} × ${height}`).toBe(true);
    }
    if (original) await page.setViewportSize(original);
  }
  if (!isMobile) await verifySizes();
  await veggie.click();
  await page.getByRole('button', { name: /Pure vegetarian menus/ }).click();
  await expect(page.getByRole('heading', { name: 'No pure vegetarian menus nearby' })).toBeVisible();
  await capture('pure-vegetarian');
  await page.getByRole('button', { name: 'View cart' }).click();
  const cart = page.getByRole('dialog', { name: 'Your cart' });
  await expect(cart.getByText('1 item', { exact: true })).toBeVisible();
  await expect(cart.getByText(/mixed menu/)).toBeVisible();
  await cart.getByRole('button', { name: 'Close', exact: true }).click();
  await veggie.click();
  await page.getByRole('button', { name: /Off Browse all eligible/ }).click();
  await expect(page.locator('.shell')).toHaveAttribute('data-theme', 'red');
  if (!isMobile) await verifySizes();

  async function send(message: string) {
    await page.getByRole('textbox', { name: 'Message Genie' }).fill(message);
    await page.getByRole('button', { name: 'Send message' }).click();
  }
  await expect(page.locator('.restaurant').first()).toBeVisible();
  const scrollBefore = await page.locator('main').evaluate(node => { node.scrollTop = 370; return node.scrollTop; });
  expect(scrollBefore).toBeGreaterThan(0);
  await send('Make it two');
  await expect(page.getByText(/Updated the quantity to 2/)).toBeVisible();
  await page.getByRole('button', { name: 'Back to discovery' }).click();
  await expect.poll(() => page.locator('main').evaluate(node => node.scrollTop)).toBe(scrollBefore);
  await capture('minimized');
  await page.goBack();
  await expect(page.getByText(/Updated the quantity to 2/)).toBeVisible();
  await send('Pure veg dosa');
  await expect(page.getByText('The nearby catalog has no fully vegetarian menus.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Search mixed-menu restaurants' }).click();
  const genieReply = page.locator('.message.assistant').last();
  await expect(genieReply.locator('.dish-row').first()).toBeVisible();
  const activity = genieReply.getByRole('region', { name: 'Genie activity' });
  await activity.getByRole('button').click();
  await expect(activity.getByText('search_restaurants', { exact: true })).toBeVisible();
  await expect(activity.getByText(/Completed · \d+ ms/)).toBeVisible();
  await capture('activity');
  await send('Find dosa');
  await expect(genieReply.locator('.dish-row').first()).toBeVisible();
  await send('Yes find pizza under 250');
  await expect(page.getByText(/couldn’t find pizza/)).toBeVisible();
  await send('yes whatever is available under 200');
  await expect(page.locator('.message.assistant').last().locator('.dish-row').first()).toBeVisible();
  await expect(page.locator('.message.assistant').last()).not.toContainText('pizza');
  await capture('genie');

  await page.getByRole('button', { name: 'View cart' }).click();
  await expect(cart.getByText('2 items')).toBeVisible();
  await capture('cart');
  await cart.getByRole('button', { name: 'Review order' }).click();
  await expect(cart.getByText('Payable total')).toBeVisible();
  await capture('checkout');
  await cart.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByRole('heading', { name: 'Order placed' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your orders.' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Delivery progress' })).toBeVisible();
  await capture('tracking');
  await page.getByRole('button', { name: 'Cancel order', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, cancel order' }).click();
  await expect(page.getByRole('heading', { name: 'Cancelled' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByRole('button', { name: /Deliver to Hyderabad, Abids/ }).click();
  await page.getByRole('button', { name: 'Edit Home' }).click();
  await page.getByLabel('Delivery address').fill('Second demo building');
  await expect(page.getByRole('status')).toContainText('Address details changed');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText(/city centre · estimated distance/)).toBeVisible();
  const changed = await (await page.request.get('/api/profile')).json();
  expect(changed.profile).toMatchObject({ lat: null, lng: null, address: 'Second demo building, Telangana' });
  await page.getByRole('button', { name: /Deliver to Hyderabad, Second demo building/ }).click();
  await page.getByRole('button', { name: 'Add address' }).click();
  await page.getByLabel('Address label').selectOption('Custom');
  await page.getByLabel('Custom label').fill('QA Office');
  await page.getByLabel('House or flat number').fill('Suite 4');
  await page.getByLabel('Delivery address').fill('Office test building');
  await page.getByLabel('PIN code').fill('500001');
  await page.getByRole('button', { name: 'Use this address' }).click();
  await expect(page.getByRole('button', { name: /Deliver to Hyderabad, Suite 4/ })).toBeVisible();
  await page.getByRole('button', { name: /Deliver to Hyderabad, Suite 4/ }).click();
  await page.getByRole('button', { name: 'Set QA Office as default' }).click();
  await expect(page.locator('.saved-addresses li').first()).toContainText('Default');
  await capture('addresses');
  await page.getByRole('button', { name: 'Use Home' }).click();
  await expect(page.getByRole('button', { name: /Deliver to Hyderabad, Second demo building/ })).toBeVisible();
  await page.getByRole('button', { name: 'Account preferences' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const dialog = page.getByRole('dialog');
  if (await dialog.getByRole('heading', { name: 'Create your account' }).isVisible()) {
    await dialog.getByRole('button', { name: /Already have an account/ }).click();
  }
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Password').fill('incorrect-password');
  await dialog.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('incorrect');
  await dialog.getByLabel('Password').fill(password);
  await dialog.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(errors).toEqual([]);
});

test('sign-in failures stay in the authentication dialog and clear on switching or closing', async ({ page }) => {
  await page.goto('/');
  const launch = page.getByRole('banner').getByRole('button', { name: 'Sign in', exact: true });
  await launch.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Email').fill(`incorrect-${randomUUID()}@example.test`);
  await dialog.getByLabel('Password').fill('wrong-password-123');
  const submitted = page.waitForResponse(response => response.url().endsWith('/api/auth/login'));
  await dialog.getByRole('button', { name: 'Sign in', exact: true }).click();
  expect((await submitted).status()).toBe(401);
  const error = 'Email or password is incorrect.';
  await expect(dialog.getByRole('alert')).toHaveText(error);
  await expect(page.locator('main').getByText(error)).toHaveCount(0);
  await dialog.getByRole('button', { name: /New to Twiggy/ }).click();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await dialog.getByRole('button', { name: /Already have an account/ }).click();
  await dialog.getByLabel('Email').fill(`incorrect-${randomUUID()}@example.test`);
  await dialog.getByLabel('Password').fill('wrong-password-123');
  await dialog.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText(error);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toBeHidden();
  await launch.click();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await dialog.getByRole('button', { name: /New to Twiggy/ }).click();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await launch.click();
  await expect(dialog.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
});

test('real MCP client validates bearer scope and discovers and calls the eight tools', async ({ request, baseURL, isMobile }) => {
  test.skip(isMobile, 'Transport is covered once');
  expect((await request.post('/mcp', { data: {} })).status()).toBe(401);
  const response = await request.post('/api/eval/token', { data: { diet: 'veg', allergens: ['peanuts'], city: 'Bengaluru', budget: 500 } });
  expect(response.ok()).toBe(true);
  const { token } = await response.json();
  const authHeaders = { Authorization: 'Bearer ' + token };
  expect((await request.post('/mcp', { headers: authHeaders, data: { body: 'x'.repeat(17_000) } })).status()).toBe(413);
  expect((await request.post('/mcp', { headers: { ...authHeaders, Origin: 'https://example.test' }, data: {} })).status()).toBe(403);
  expect((await request.get('/api/profile', { headers: { Authorization: 'Bearer ' + token } })).status()).toBe(401);
  const client = new Client({ name: 'browser-suite-mcp', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL('/mcp', baseURL), { requestInit: { headers: { Authorization: 'Bearer ' + token } } });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    expect(tools.map(tool => tool.name)).toEqual(['search_restaurants', 'get_menu', 'add_to_cart', 'view_cart', 'preview_order', 'place_order', 'track_order', 'cancel_order']);
    async function call(name: string, args: Record<string, unknown> = {}) { return client.callTool({ name, arguments: args }); }
    expect((await call('get_menu', { restaurant_id: 'not-an-id' })).isError).toBe(true);
    expect((await call('search_restaurants', { query: 'Chaat Hub 1' })).structuredContent).toMatchObject({ ok: true });
    expect((await call('get_menu', { restaurant_id: 'R001' })).structuredContent).toMatchObject({ ok: true });
    expect((await call('add_to_cart', { dish_id: 'D0001', quantity: 1 })).structuredContent).toMatchObject({ ok: true });
    expect((await call('view_cart')).structuredContent).toMatchObject({ data: { total: 343 } });
    const preview = ((await call('preview_order')).structuredContent as { data: { confirmation_id: string } }).data;
    const order = (await call('place_order', { confirmation_id: preview.confirmation_id })).structuredContent;
    expect(order).toMatchObject({ data: { status: 'PLACED' } });
    expect((await call('track_order')).structuredContent).toMatchObject({ ok: true });
    expect((await call('cancel_order')).structuredContent).toMatchObject({ data: { status: 'CANCELLED' } });
  } finally { await client.close(); }
});

test('Genie history survives login and works in a separate browser context', async ({ page, browser, isMobile }) => {
  const email = `history-${randomUUID()}@example.test`, password = 'local-test-password';
  expect((await page.request.post('/api/auth/register', { data: { name: 'History Tester', email, password, city: 'Hyderabad' } })).ok()).toBe(true);
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button', { name: 'Genie' }).click();
  const send = async (prompt: string) => {
    await page.getByRole('textbox', { name: 'Message Genie' }).fill(prompt);
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page.locator('.message.assistant').last().getByRole('button', { name: /add/i }).first()).toBeVisible();
  };
  await send('Find dosa');
  await page.getByRole('button', { name: 'New chat', exact: true }).click();
  await expect(page.getByText('Find dosa', { exact: true })).toHaveCount(0);
  await send('Find vegetarian options');
  await page.getByRole('button', { name: 'Conversation history', exact: true }).click();
  const history = isMobile ? page.getByRole('dialog', { name: 'Conversation history' }) : page.getByRole('complementary', { name: 'Conversation history' });
  await history.getByRole('button', { name: 'Rename Find dosa' }).click();
  await history.getByLabel('Conversation name').fill('Weekend dosa');
  await history.getByRole('button', { name: 'Save name' }).click();
  await history.getByRole('button', { name: 'Weekend dosa', exact: true }).click();
  await expect(page.getByText('Find dosa', { exact: true })).toBeVisible();
  await expect(page.getByText(/Past results/).first()).toBeVisible();
  const own = await page.request.get('/api/conversations?q=Weekend');
  const { conversations: [{ id: historyId }] } = await own.json();
  await page.reload();
  await expect(page.getByText('Find dosa', { exact: true })).toBeVisible();
  expect((await page.request.post('/api/tools/view_cart', { data: {} }).then(response => response.json())).items).toEqual([]);
  await page.getByRole('button', { name: 'Account preferences' }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();

  await page.request.post('/api/auth/register', { data: {
    name: 'Other Tester', email: `history-other-${randomUUID()}@example.test`, password, city: 'Hyderabad',
  } });
  expect((await page.request.get(`/api/conversations/${historyId}`)).status()).toBe(404);
  expect((await page.request.post(`/api/conversations/${historyId}`, { data: { op: 'rename', title: 'Foreign edit' } })).status()).toBe(404);

  const separate = await browser.newContext();
  try {
    const tab = await separate.newPage();
    await tab.goto(new URL('/', page.url()).href);
    await tab.getByRole('banner').getByRole('button', { name: 'Sign in', exact: true }).click();
    const dialog = tab.getByRole('dialog', { name: 'Sign in' });
    await dialog.getByLabel('Email').fill(email);
    await dialog.getByLabel('Password').fill(password);
    await dialog.getByRole('button', { name: 'Sign in', exact: true }).click();
    const location = tab.getByRole('dialog', { name: 'Delivery location' });
    await location.getByRole('button', { name: 'Close', exact: true }).click();
    await tab.getByRole('navigation').getByRole('button', { name: 'Genie' }).click();
    await tab.getByRole('button', { name: 'Conversation history', exact: true }).click();
    const list = tab.getByRole(isMobile ? 'dialog' : 'complementary', { name: 'Conversation history' });
    await list.getByRole('textbox', { name: 'Search conversations' }).fill('Weekend');
    await expect(list.getByRole('button', { name: 'Weekend dosa', exact: true })).toBeVisible();
    await expect(list.getByRole('button', { name: 'Find vegetarian options', exact: true })).toHaveCount(0);
    await list.getByRole('button', { name: 'Delete Weekend dosa' }).click();
    await list.getByRole('button', { name: 'Delete conversation', exact: true }).click();
    await expect(list.getByText('No conversations match.')).toBeVisible();
  } finally { await separate.close(); }
});

test('personal MCP preview requires the linked browser account and orders persist after checkout closes', async ({ page, browser, baseURL, isMobile }) => {
  const email = `connector-${randomUUID()}@example.test`, password = 'local-test-password';
  expect((await page.request.post('/api/auth/register', {
    data: { name: 'Connector Tester', email, password, city: 'Bengaluru' },
  })).ok()).toBe(true);
  expect((await page.request.post('/api/location', { data: { city: 'Bengaluru', address: 'Connector demo address', lat: null, lng: null } })).ok()).toBe(true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Account preferences' }).click();
  await page.getByRole('button', { name: 'Connected assistants' }).click();
  const dialog = page.getByRole('dialog', { name: 'Connected assistants' });
  await dialog.getByLabel('Token name').fill('QA Inspector');
  await dialog.getByRole('button', { name: 'Create access token' }).click();
  const bearer = (await dialog.getByLabel('New token · shown once').inputValue()).trim();
  expect(bearer.length).toBe(43);
  const headers = { Authorization: 'Bearer ' + bearer };
  const client = new Client({ name: 'customer-integration-test', version: '1.0' });
  const separate = await browser.newContext(isMobile ? { isMobile: true, hasTouch: true, viewport: { width: 393, height: 740 } } : {});
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', baseURL), { requestInit: { headers } }));
    const tools = (await client.listTools()).tools;
    expect(tools).toHaveLength(8);
    expect(tools.every(tool => tool.inputSchema && tool.outputSchema)).toBe(true);
    expect((await page.request.post('/mcp', { headers: { Authorization: 'Bearer ' + 'x'.repeat(43) }, data: {} })).status()).toBe(401);
    async function call(name: string, args: Record<string, unknown> = {}) { return client.callTool({ name, arguments: args }); }
    expect((await call('search_restaurants', { query: 'Chaat Hub 1' })).structuredContent).toMatchObject({ ok: true });
    expect((await call('get_menu', { restaurant_id: 'R001' })).structuredContent).toMatchObject({ ok: true });
    await call('add_to_cart', { dish_id: 'D0001' });
    expect((await page.request.post('/api/tools/view_cart', { data: {} }).then(response => response.json())).total).toBe(343);
    await page.request.post('/api/tools/add_to_cart', { data: { dish_id: 'D0001', quantity: 2, operation: 'set' } });
    expect((await call('view_cart')).structuredContent).toMatchObject({ data: { total: 686, account: { name: 'Connector Tester', email }, simulation: true } });
    const review = ((await call('preview_order')).structuredContent as { data: { confirmation_id: string; checkout_url: string } }).data;
    expect((await call('place_order', { confirmation_id: review.confirmation_id })).structuredContent)
      .toMatchObject({ ok: false, error: { code: 'WEB_CHECKOUT_REQUIRED' } });
    const checkout = { confirmation_id: review.confirmation_id };
    expect((await separate.request.post(baseURL + '/api/checkout', { headers, data: checkout })).status()).toBe(401);
    const tab = await separate.newPage();
    await tab.goto(review.checkout_url);
    await expect(tab.getByRole('button', { name: 'Sign in to Twiggy' })).toBeVisible();
    expect((await tab.request.post('/api/auth/register', { data: {
      name: 'Other user', email: `other-${randomUUID()}@example.test`, password, city: 'Bengaluru',
    } })).ok()).toBe(true);
    expect((await tab.request.post('/api/checkout/review', { data: checkout })).status()).toBe(409);
    expect((await tab.request.post('/api/checkout', { data: checkout })).status()).toBe(409);
    await tab.request.post('/api/auth/logout', { data: {} });
    await tab.reload();
    await tab.getByRole('button', { name: 'Sign in to Twiggy' }).click();
    const form = tab.getByRole('dialog', { name: 'Sign in' });
    await form.getByLabel('Email').fill(email);
    await form.getByLabel('Password').fill(password);
    await form.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(tab.locator('.preview')).toContainText(email);
    await expect(tab.locator('.preview')).toContainText('₹686');
    await tab.getByRole('button', { name: 'Place order' }).click();
    await expect(tab.locator('.tracking')).toContainText('Order placed');
    await tab.close();
    expect((await page.request.get('/api/orders').then(response => response.json())).orders[0]).toMatchObject({ status: 'PLACED' });
    const tracking = (await call('track_order')).structuredContent as { data: { order_id: string; tracking_url: string } };
    expect(tracking).toMatchObject({ data: { status: 'PLACED', account: { email }, simulation: true } });
    expect((await page.request.post('/api/checkout', { data: checkout })).status()).toBe(409);
    const events = baseURL + '/api/order-status/' + tracking.data.order_id + '/events';
    expect((await fetch(events, { headers })).status).toBe(401);
    const cookies = await separate.cookies();
    const stream = await fetch(events, { headers: { Cookie: cookies.map(cookie => cookie.name + '=' + cookie.value).join('; ') },
      signal: AbortSignal.timeout(18_000) });
    expect(stream.headers.get('content-type')).toContain('text/event-stream');
    const reader = stream.body!.pipeThrough(new TextDecoderStream()).getReader();
    try {
      expect((await reader.read()).value).toContain('"status":"PLACED"');
      expect((await call('cancel_order')).structuredContent).toMatchObject({ data: { status: 'CANCELLED' } });
      expect((await reader.read()).value).toContain('"status":"CANCELLED"');
    } finally { await reader.cancel(); }
    const reopened = await separate.newPage();
    await reopened.goto(tracking.data.tracking_url);
    await expect(reopened.locator('.tracking')).toContainText('Cancelled');
    expect((await page.request.get('/api/orders').then(response => response.json())).orders[0]).toMatchObject({ status: 'CANCELLED' });
    await dialog.getByRole('button', { name: 'Revoke QA Inspector' }).click();
    await dialog.getByRole('button', { name: 'Confirm revoke' }).click();
    await expect(dialog.getByText('Access token revoked.')).toBeVisible();
    expect((await page.request.post('/mcp', { headers, data: {} })).status()).toBe(401);
  } finally { await client.close(); await separate.close(); }
});

test('voice transcript stays editable and permission errors stay in the composer', async ({ page }) => {
  await page.addInitScript({ content: "window.SpeechRecognition = class { start() { setTimeout(() => { this.onerror({error:'not-allowed'}); this.onend(); }, 20); } abort() {} };" });
  await page.goto('/');
  await page.getByRole('button', { name: 'Voice input', exact: true }).click();
  await expect(page.locator('.voice-error')).toContainText('Microphone access was denied');
  await page.evaluate(() => {
    const browser = window as Window & { SpeechRecognition?: unknown };
    browser.SpeechRecognition = class {
      onresult?: (result: unknown) => void;
      onend?: () => void;
      start() { setTimeout(() => this.onresult?.({ results: [{ isFinal: true, 0: { transcript: 'Find dosa' } }] }), 25); }
      stop() { this.onend?.(); }
      abort() {}
    };
  });
  await page.getByRole('button', { name: 'Voice input', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Message Genie' })).toHaveValue('Find dosa');
  await page.getByRole('button', { name: 'Stop listening' }).click();
  await expect(page.getByRole('textbox', { name: 'Message Genie' })).toHaveValue('Find dosa');
  await page.getByRole('textbox', { name: 'Message Genie' }).fill('Find vegetarian dosa');
  await expect(page.getByRole('textbox', { name: 'Message Genie' })).toHaveValue('Find vegetarian dosa');
  await expect(page.locator('.message.user')).toHaveCount(0);
});

test('guest can dismiss welcome, browse menus and keep an unsent Genie draft', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.permissions, 'query', { value: async () => ({ state: 'denied' }) });
  });
  await page.goto('/');
  const welcome = page.getByRole('dialog', { name: 'Welcome to Twiggy' });
  await welcome.getByRole('button', { name: 'Continue as a guest' }).click();
  await page.reload();
  const setup = page.getByRole('region', { name: 'Good food is closer than you think.' });
  await expect(welcome).toHaveCount(0);
  await setup.getByRole('button', { name: 'Use my current location' }).click();
  const location = page.getByRole('dialog', { name: 'Delivery location' });
  await expect(location.getByRole('status')).toContainText('permission is blocked');
  await location.getByRole('button', { name: 'Close', exact: true }).click();

  const prompt = 'Find dosa';
  const input = page.getByRole('textbox', { name: 'Message Genie' });
  await input.fill(prompt);
  await page.getByRole('button', { name: 'Send message' }).click();
  await location.getByLabel('Delivery city').selectOption('Hyderabad');
  await location.getByLabel('Delivery address').fill('Public landmark QA');
  await location.getByRole('button', { name: 'Browse nearby restaurants' }).click();
  const login = page.getByRole('dialog', { name: 'Sign in' });
  await expect(login.getByText(/saved as a draft/)).toBeVisible();
  await login.getByRole('button', { name: 'Close', exact: true }).click();
  await page.locator('.restaurant').first().click();
  await expect(page.locator('.dish-row').first()).toBeVisible();
  await page.reload();
  await expect(input).toHaveValue(prompt);
  expect((await page.request.post('/api/tools/add_to_cart', { data: { dish_id: 'D0001' } })).status()).toBe(401);
  await page.getByRole('button', { name: 'Send message' }).click();
  await login.getByRole('button', { name: /New to Twiggy/ }).click();
  await login.getByLabel('Name', { exact: true }).fill('Guest onboarding QA');
  await login.getByLabel('Email').fill('onboarding-' + randomUUID() + '@example.test');
  await login.getByLabel('Password').fill('local-test-password');
  await login.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(location.getByLabel('Delivery address')).toHaveValue('Public landmark QA');
  await location.getByRole('button', { name: 'Use this address' }).click();
  await expect(location).toBeHidden();
  await expect(input).toHaveValue(prompt);
  await expect(page.locator('.message.user')).toHaveCount(0);
});
