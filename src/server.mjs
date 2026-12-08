import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { collectNetworkInfo, createCareerServer } from './career-server.mjs';

export { collectNetworkInfo, createCareerServer } from './career-server.mjs';

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '0.0.0.0';
  const server = createCareerServer();
  server.listen(port, host, () => {
    const netInfo = collectNetworkInfo({ port, host });
    console.log(`Super League Online Server aktiv: ${netInfo.localUrl}`);
    if (host === '0.0.0.0' || host === '::') {
      for (const addr of netInfo.addresses.slice(0, 4)) {
        console.log(`  [${addr.kind}] ${addr.interfaceName}: ${addr.baseUrl}`);
      }
    }
  });
}
