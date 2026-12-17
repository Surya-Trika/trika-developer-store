import { execFile } from 'node:child_process';

/**
 * The Docker CLI, run as a child process. It honours DOCKER_HOST, so the
 * deployer can use a restricted socket proxy instead of the raw socket.
 * Arguments are passed as an array (no shell), so ids and labels are never
 * interpreted as shell syntax.
 */
export class DockerError extends Error {
  override name = 'DockerError';
  constructor(
    message: string,
    /** Everything the command wrote to stderr. */
    readonly output = '',
  ) {
    super(message);
  }
}

export function docker(args: string[], options: { timeoutMs?: number; input?: string } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'docker',
      args,
      { maxBuffer: 32 * 1024 * 1024, timeout: options.timeoutMs ?? 60_000, env: { ...process.env, DOCKER_CLI_HINTS: 'false' } },
      (error, stdout, stderr) => {
        if (error) {
          const detail = (stderr || error.message).trim().split('\n').slice(-12).join('\n');
          reject(new DockerError(`docker ${args[0]} failed: ${detail}`, stderr || error.message));
          return;
        }
        resolve(stdout.trim());
      },
    );
    if (options.input !== undefined) child.stdin?.end(options.input);
  });
}

export async function dockerAvailable(): Promise<boolean> {
  try {
    await docker(['version', '--format', '{{.Server.Version}}'], { timeoutMs: 10_000 });
    return true;
  } catch {
    return false;
  }
}

/** Creates the shared tenant network once. */
export async function ensureNetwork(name: string): Promise<void> {
  const existing = await docker(['network', 'ls', '--filter', `name=^${name}$`, '--format', '{{.Name}}']);
  if (existing.split('\n').includes(name)) return;
  try {
    await docker(['network', 'create', '--driver', 'bridge', '--label', 'trika.managed=deployer', name]);
  } catch (error) {
    // Another deployer instance may have created it at the same moment.
    const again = await docker(['network', 'ls', '--filter', `name=^${name}$`, '--format', '{{.Name}}']);
    if (!again.split('\n').includes(name)) throw error;
  }
}

export interface ContainerInfo {
  id: string;
  name: string;
  image: string;
  state: string;
  labels: Record<string, string>;
  createdAt: string;
}

const parseLabels = (raw: string): Record<string, string> =>
  Object.fromEntries(
    raw
      .split(',')
      .filter(Boolean)
      .map((pair) => {
        const i = pair.indexOf('=');
        return [pair.slice(0, i), pair.slice(i + 1)];
      }),
  );

/** Containers carrying every given label (key=value). */
export async function listContainers(labels: string[]): Promise<ContainerInfo[]> {
  const out = await docker(['ps', '-a', '--no-trunc', ...labels.flatMap((l) => ['--filter', `label=${l}`]), '--format', '{{json .}}']);
  return out
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const c = JSON.parse(line) as { ID: string; Names: string; Image: string; State: string; Labels: string; CreatedAt: string };
      return { id: c.ID, name: c.Names, image: c.Image, state: c.State, labels: parseLabels(c.Labels), createdAt: c.CreatedAt };
    });
}

/** "healthy", "unhealthy", "starting", or the container state when it has no health check. */
export async function healthOf(container: string): Promise<string> {
  const out = await docker(['inspect', '--format', '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}', container]);
  return out.trim();
}

export async function logsTail(container: string, lines = 40): Promise<string> {
  try {
    return await docker(['logs', '--tail', String(lines), container], { timeoutMs: 10_000 });
  } catch {
    return '';
  }
}

export async function removeContainer(container: string): Promise<void> {
  await docker(['rm', '-f', container], { timeoutMs: 60_000 }).catch(() => undefined);
}

export interface ImageInfo {
  ref: string;
  tag: string;
  createdAt: string;
}

/** Images of a repository, newest first. */
export async function listImages(repo: string): Promise<ImageInfo[]> {
  const out = await docker(['image', 'ls', repo, '--format', '{{.Repository}}:{{.Tag}}\t{{.Tag}}\t{{.CreatedAt}}']);
  return out
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [ref, tag, createdAt] = line.split('\t') as [string, string, string];
      return { ref, tag, createdAt };
    })
    .filter((i) => i.tag !== '<none>')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function imageExists(ref: string): Promise<boolean> {
  try {
    await docker(['image', 'inspect', '--format', '{{.Id}}', ref]);
    return true;
  } catch {
    return false;
  }
}

export async function removeImage(ref: string): Promise<void> {
  await docker(['rmi', ref]).catch(() => undefined);
}
