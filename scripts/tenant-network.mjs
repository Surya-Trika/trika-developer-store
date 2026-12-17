// Creates the Docker network Traefik and the tenant containers share (TENANT_NETWORK, default
// trika-tenants), if it is missing. docker-compose.yml declares it external, so neither Compose
// nor the deployer owns it, and either can start first.
import { execFileSync } from 'node:child_process';

const name = process.env.TENANT_NETWORK || 'trika-tenants';
const run = (args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

try {
  const existing = run(['network', 'ls', '--filter', `name=^${name}$`, '--format', '{{.Name}}']);
  if (!existing.split('\n').includes(name)) {
    run(['network', 'create', '--driver', 'bridge', '--label', 'trika.managed=deployer', name]);
    console.log(`Created Docker network ${name}`);
  }
} catch (error) {
  console.error(`Could not create the Docker network ${name}: ${error.stderr || error.message}`);
  process.exit(1);
}
