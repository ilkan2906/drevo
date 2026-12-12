/* Включение GitHub Pages и запуск деплоя.
   Токен берётся из GH_TOKEN (в файл не пишется). */
const TOKEN = process.env.GH_TOKEN;
const OWNER = 'ilkan2906';
const REPO = 'drevo';

const api = async (method, path, body) => {
  const response = await fetch('https://api.github.com' + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + TOKEN,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'drevo-deploy'
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (e) {
    data = text;
  }
  return { status: response.status, data };
};

const me = await api('GET', '/user');
console.log('токен:', me.status, me.data && me.data.login);

const before = await api('GET', `/repos/${OWNER}/${REPO}/pages`);
console.log('pages до:', before.status, before.status === 404 ? 'не включён' : JSON.stringify(before.data).slice(0, 200));

if (before.status === 404) {
  const created = await api('POST', `/repos/${OWNER}/${REPO}/pages`, { build_type: 'workflow' });
  console.log('pages создать:', created.status, JSON.stringify(created.data).slice(0, 300));
} else {
  const patched = await api('PUT', `/repos/${OWNER}/${REPO}/pages`, { build_type: 'workflow' });
  console.log('pages обновить:', patched.status, JSON.stringify(patched.data).slice(0, 200));
}

const after = await api('GET', `/repos/${OWNER}/${REPO}/pages`);
console.log('pages после:', after.status, JSON.stringify({
  html_url: after.data && after.data.html_url,
  build_type: after.data && after.data.build_type,
  status: after.data && after.data.status
}));

const dispatch = await api('POST', `/repos/${OWNER}/${REPO}/actions/workflows/pages.yml/dispatches`, { ref: 'main' });
console.log('запуск workflow:', dispatch.status, dispatch.status === 204 ? 'принят' : JSON.stringify(dispatch.data).slice(0, 200));
