// Scheduled catalog jobs and translation workers never need chat credentials.
// Keep the web process's other secrets out of the child environment as well.
export function workerEnv(kind: 'import' | 'translation', source = process.env) {
  const base = [
    'PATH',
    'HOME',
    'USERPROFILE',
    'SYSTEMROOT',
    'WINDIR',
    'TEMP',
    'TMP',
    'TMPDIR',
    'LANG',
    'LC_ALL',
    'TZ',
    'DATA_DIR',
  ]
  const allowed = new Set(
    base.concat(
      kind === 'import'
        ? [
            'SOURCES',
            'HTTP_PROXY',
            'HTTPS_PROXY',
            'NO_PROXY',
            'NODE_EXTRA_CA_CERTS',
            'SSL_CERT_FILE',
            'SSL_CERT_DIR',
            'NODE_USE_SYSTEM_CA',
          ]
        : ['TRANSLATION_PYTHON', 'TRANSLATION_MODELS'],
    ),
  )
  return Object.fromEntries(Object.entries(source).filter(([name]) => allowed.has(name.toUpperCase())))
}
