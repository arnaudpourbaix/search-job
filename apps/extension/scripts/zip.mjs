// Archive de l'extension (pour le Chrome Web Store ou un partage) : extension.zip.
import { execFileSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const output = join(root, 'extension.zip')
if (existsSync(output)) rmSync(output)
const files = ['manifest.json', 'options.html', 'content.css', 'dist']
if (process.platform === 'win32') {
  execFileSync(
    'powershell',
    ['-NoProfile', '-Command', `Compress-Archive -Path ${files.join(',')} -DestinationPath extension.zip`],
    { cwd: root, stdio: 'inherit' },
  )
} else {
  execFileSync('zip', ['-r', 'extension.zip', ...files], { cwd: root, stdio: 'inherit' })
}
console.log(`Archive créée : ${output}`)
