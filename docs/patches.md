# Patches

Documentation for VSCodium patches applied on top of VS Code.

---

## Single-window Projects

Start from a clean fork checkout and create an update branch. Fetch the official
VSCodium repository and merge its stable release changes into that branch. Use
the incoming `upstream/stable.json` pin and keep these two in the common patch stack,
in this order, since the second builds on the first:

- `patches/82-ui-single-window-projects.patch`: several projects in one window
- `patches/83-ui-import-from-editors.patch`: import from VS Code

Everything else this fork adds to VS Code itself belongs in a patch of its own too.
Outside `patches/`, the fork changes files of the original project only in
`README.md`, `docs/patches.md`, `.github/workflows` and `build/osx/prepare_assets.sh`,
so those are the only places where a merge can conflict.

As a guide to the effort: against VS Code 1.151.1, eight releases after 1.143.1, a
three-way merge of both patches left 8 conflicts in 6 files, all in
`src/vs/platform`.

Use the Node.js version specified in `.nvmrc` and have Git available. Run this
from the fork root (the checkout path is optional):

```sh
node dev/check-projects-patch.mjs [path-to-vscode-checkout]
```

The check reads the pinned VS Code commit from the local `vscode` Git checkout.
Pass another checkout path as the first argument if needed. If the commit is
missing, fetch the SHA from `upstream/stable.json` into that checkout and rerun.
The check applies the stable overlays, JSON removals and Windows, Linux and macOS
patch stacks using a temporary Git index and object store. It does not fetch or
change either checkout. If a future patch touches the generated root `product.json`,
verify that patch through `prepare_vscode.sh` in a disposable build checkout.

If the check finds a conflict, refresh the named patch in a disposable checkout
using the upstream [patch update process](howto-build.md#patch-update-process).
The upstream helpers can reset the VS Code checkout. Rebase the feature patch
against the new pin and preceding patches in disposable source, rerun the check,
then run the normal fork build and smoke test project switching with live
editors, terminals, Source Control, tasks and
debugging. The preflight checks patch application. Normal builds still cover
product configuration, compilation and platform packaging.

Future binaries need to come from the updated fork to carry Projects forward.
The stock VSCodium updater installs stock releases. For a local build, set
`DISABLE_UPDATE=yes` during the build if you want to disable those updates.

## fix-policies

**Replace `@vscode/policy-watcher` with `@vscodium/policy-watcher`**

VS Code uses `@vscode/policy-watcher` to enforce Group Policy Objects (GPOs) on
Windows. That package reads from:

```
HKLM\SOFTWARE\Policies\Microsoft\<productName>
```

VSCodium forks this into `@vscodium/policy-watcher`, which takes a separate
`vendorName` argument. The `createWatcher()` call becomes:

```ts
createWatcher('VSCodium', this.productName, ...)
```

Because VSCodium sets `product.nameLong = 'VSCodium'` (via `prepare_vscode.sh`),
`this.productName` resolves to `'VSCodium'` at runtime. Therefore, the final
Windows registry key that VSCodium reads policies from is:

```
HKLM\SOFTWARE\Policies\VSCodium\VSCodium\<PolicyName>
```

(or `HKCU\SOFTWARE\Policies\VSCodium\VSCodium\<PolicyName>` for per-user policies)

This differs from VS Code's path (`Microsoft\VSCode`) and is the root cause of
[issue #2714](https://github.com/VSCodium/vscodium/issues/2714) where users mirror
VS Code's registry structure and find their GPOs ignored. Enterprise admins must
use the VSCodium-specific registry path.

### References

- [VSCodium issue #2714](https://github.com/VSCodium/vscodium/issues/2714)
- [VSCodium/policy-watcher — RegistryPolicy.hh](https://github.com/VSCodium/policy-watcher/blob/main/src/windows/RegistryPolicy.hh)
