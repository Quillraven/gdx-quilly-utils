import {ChangeDetectionStrategy, Component, signal} from '@angular/core';
import {FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators} from '@angular/forms';
import {ErrorAlertComponent} from '../error-alert/error-alert.component';
import {DownloadService} from '../../services/download.service';
import {ValidationService} from '../../services/validation.service';
import {FormFieldComponent} from '../form-field/form-field.component';
import JSZip from 'jszip';

const FILES_TO_UPDATE = ['kt', 'kts', 'md'];
const LINE_ENDING = '\n';
const KOTLIN_DEFAULT_VERSION = '2.5.0';
const ROOT_FOLDER = 'gdx-kotlin-template-master/';

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Component({
  selector: 'app-gradle-kotlin-template',
  imports: [
    FormsModule,
    ReactiveFormsModule,
    ErrorAlertComponent,
    FormFieldComponent
  ],
  templateUrl: './gradle-kotlin-template.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './gradle-kotlin-template.component.css'
})
export class GradleKotlinTemplateComponent {
  errorDetails = signal<string | null>(null);

  // Form group for validation
  form: FormGroup;

  // Java version options for the radio buttons
  javaVersionOptions: string[] = ['17', '21', '25'];

  constructor(
    private fb: FormBuilder,
    private downloadService: DownloadService,
    private validationService: ValidationService
  ) {
    this.form = this.fb.group({
      projectName: ['MyGdxGame', [Validators.required, this.validationService.noSpacesValidator]],
      packageName: ['io.github', [Validators.required, this.validationService.packageNameValidator]],
      javaVersion: ['25', Validators.required],
      kotlinVersion: [KOTLIN_DEFAULT_VERSION, [Validators.required, this.validationService.validKotlinVersionValidator]],
      mainClassName: ['GdxGame', [Validators.required, this.validationService.noSpacesValidator]],
      // launcher options
      desktopLauncher: [true],
      teaVmLauncher: [true],
      // dependency options
      gdxAiDep: [false],
      fleksDep: [true],
      b2dDep: [false],
      freetypeDep: [true],
      ktxTiledDep: [true],
      ktxPrefsDep: [true],
      ktxI18nDep: [false],
      ktxScene2dDep: [false],
      gdxControllersDep: [false],
      textraTypistDep: [true],
      freeTypistDep: [true],
      kotlinxSerializationDep: [true],
      toolsDep: [true],
    });
  }

  async downloadTemplate(): Promise<void> {
    this.errorDetails.set(null);

    if (this.form.invalid) {
      this.errorDetails.set("Form is invalid. Please correct the errors.");
      return;
    }

    const desktopLauncher: boolean = this.form.get('desktopLauncher')?.value === true;
    const teaVmLauncher: boolean = this.form.get('teaVmLauncher')?.value === true;
    if (!desktopLauncher && !teaVmLauncher) {
      this.errorDetails.set("Please select at least one launcher option");
      return;
    }

    try {
      // URL to the template zip file hosted on GitHub Pages
      const templateUrl = `https://quillraven.github.io/gdx-kotlin-template/gdx-kotlin-template-master.zip?v=${Date.now()}`;

      // Fetch the template zip file
      const response = await fetch(templateUrl);
      if (!response.ok) {
        this.errorDetails.set(`Failed to fetch template: ${response.statusText}`);
        return;
      }
      const zipBlob = await response.blob();

      // Load the zip file with JSZip
      const jszip = new JSZip();
      const zip = await jszip.loadAsync(zipBlob);

      // Get form values
      const projectName = this.form.get('projectName')?.value || 'MyGdxGame';

      // 1. update file content without structural changes
      await this.updateVersionCatalog(zip);
      await this.updateDependencies(zip, projectName);
      await this.updateMainClass(zip);

      // 2. update structure
      await this.updatePackageName(zip);
      await this.updateRootFolderName(zip, projectName);

      // Generate a filename based on the project name
      const filename = `${projectName}.zip`;

      // Generate the modified zip
      const modifiedZipBlob = await zip.generateAsync({type: 'blob'});

      // Download the modified zip file
      await this.downloadService.downloadZip(modifiedZipBlob, filename);
    } catch (error) {
      console.error('Error downloading template:', error);
      if (error instanceof Error) {
        this.errorDetails.set(error.message);
      } else {
        this.errorDetails.set(String(error));
      }
    }
  }

  private async updateRootFolderName(zip: JSZip, projectName: string) {
    const oldPath = ROOT_FOLDER;
    const newPath = `${projectName}/`;
    if (oldPath === newPath) {
      return;
    }

    const filesToMove: string[] = [];

    // Ensure the paths end with a slash to correctly identify folder contents
    const oldFolder = oldPath.endsWith('/') ? oldPath : oldPath + '/';
    const newFolder = newPath.endsWith('/') ? newPath : newPath + '/';

    // Find all files and folders under the old path
    for (const filePath in zip.files) {
      if (filePath.startsWith(oldFolder)) {
        filesToMove.push(filePath);
      }
    }

    // Create new files and folders with the new path
    for (const filePath of filesToMove) {
      const file = zip.files[filePath];
      const newFilePath = filePath.replace(oldFolder, newFolder);

      if (file.dir) {
        zip.folder(newFilePath);
      } else {
        const content = await file.async('arraybuffer');
        zip.file(newFilePath, content);
      }
    }

    // Remove the old files and folders
    for (const filePath of filesToMove) {
      zip.remove(filePath);
    }
  }

  private async updateMainClass(zip: JSZip) {
    const defaultMainClass = 'GdxGame';
    const mainClassName = this.form.get('mainClassName')?.value || 'GdxGame';
    if (defaultMainClass === mainClassName) {
      // nothing to do because main class name remains the same
      return;
    }

    // Find and update files that reference the default main class name
    let mainClassFileToRemove: string | null = null;
    for (const filePath in zip.files) {
      if (zip.files[filePath].dir) {
        // ignore directories
        continue;
      }

      const extension = filePath.split('.').pop()?.toLowerCase();
      if (!(extension && FILES_TO_UPDATE.includes(extension))) {
        continue;
      }

      try {
        const content = await zip.files[filePath].async('text');

        // Replace occurrences of the default class name with the new one
        if (content.includes(defaultMainClass)) {
          zip.file(filePath, content.replaceAll(defaultMainClass, mainClassName));
        }

        // Rename the main class file if found
        if (filePath.endsWith(`/${defaultMainClass}.kt`)) {
          const newPath = filePath.replace(`/${defaultMainClass}.kt`, `/${mainClassName}.kt`);
          zip.file(newPath, content.replaceAll(defaultMainClass, mainClassName));
          mainClassFileToRemove = filePath;
        }
      } catch (e) {
        throw new Error(`Skipping file ${filePath}: ${e}`);
      }
    }

    if (mainClassFileToRemove) {
      zip.remove(mainClassFileToRemove);
    }
  }

  private async updatePackageName(zip: JSZip) {
    const packageName = this.form.get('packageName')?.value || 'io.github';
    const defaultPackage = 'io.github';
    if (defaultPackage === packageName) {
      // nothing to do because package remains the same
      return;
    }

    const defaultPackagePath = defaultPackage.replace(/\./g, '/');
    const newPackagePath = packageName.replace(/\./g, '/');
    const foldersToRemove: string[] = [];
    const filesToProcess: string[] = [];

    // Find and update files that reference the default package name
    const keepDefaultBaseFolders = packageName.startsWith(defaultPackage);
    for (const filePath in zip.files) {
      if (zip.files[filePath].dir) {
        if (keepDefaultBaseFolders && (filePath.endsWith("io/") || filePath.endsWith("github/"))) {
          // if new package starts with the default "io.github" then we need to keep the io/github folders
          continue;
        }

        if (filePath.includes(`/kotlin/io/`)) {
          // remove original io.github folders
          foldersToRemove.push(filePath);
        }
        continue;
      }

      const extension = filePath.split('.').pop()?.toLowerCase();
      // service files reference classes by their fully qualified name and have no fixed extension
      if ((extension && FILES_TO_UPDATE.includes(extension)) || filePath.includes('/META-INF/services/')) {
        filesToProcess.push(filePath);
      }
    }

    const filesToRemove: string[] = [];
    for (const filePath of filesToProcess) {
      try {
        const content = await zip.files[filePath].async('text');

        // Replace package declarations, imports and usage in gradle files like group or main class definition
        let modifiedContent = content;
        if (content.includes(defaultPackage)) {
          const escapedPackage = escapeRegExp(defaultPackage);
          modifiedContent = content.replace(new RegExp(`package\\s+${escapedPackage}`, 'g'), `package ${packageName}`);
          modifiedContent = modifiedContent.replace(new RegExp(`import\\s+${escapedPackage}\\.(?!fourlastor\\.construo\\.Target)`, 'g'), `import ${packageName}.`);
          modifiedContent = modifiedContent.replaceAll(`"${defaultPackage}`, `"${packageName}`);
        }

        if (filePath.includes('/META-INF/services/')) {
          modifiedContent = content.replace(new RegExp(`^${escapeRegExp(defaultPackage)}\\.`, 'gm'), `${packageName}.`);
        }

        // Rename package directories if they match the pattern
        if (filePath.includes(`/kotlin/${defaultPackagePath}/`)) {
          const newPath = filePath.replace(`/kotlin/${defaultPackagePath}/`, `/kotlin/${newPackagePath}/`);

          // Create the new directory structure if needed
          const dirParts = newPath.split('/');
          let currentPath = '';
          for (let i = 0; i < dirParts.length - 1; i++) {
            currentPath += dirParts[i] + '/';
            if (!zip.files[currentPath]) {
              zip.folder(currentPath);
            }
          }

          // Add the file to the new path
          zip.file(newPath, modifiedContent);

          // Mark the old file for removal
          // We'll remove it after processing all files to avoid issues with iteration
          if (newPath !== filePath) {
            filesToRemove.push(filePath);
          }
        } else {
          // update existing file in place
          zip.file(filePath, modifiedContent);
        }
      } catch (e) {
        throw new Error(`Skipping file ${filePath}: ${e}`);
      }
    }

    // Remove the old files and folders
    for (const filePath of [...filesToRemove, ...foldersToRemove]) {
      zip.remove(filePath);
    }
  }

  private async updateVersionCatalog(zip: JSZip) {
    const javaVersion = this.form.get('javaVersion')?.value || '17';
    const gdxAi: boolean = this.form.get('gdxAiDep')?.value === true;
    const fleksDep: boolean = this.form.get('fleksDep')?.value === true;
    const b2dDep: boolean = this.form.get('b2dDep')?.value === true;
    const freetypeDep: boolean = this.form.get('freetypeDep')?.value === true;
    const ktxTiledDep: boolean = this.form.get('ktxTiledDep')?.value === true;
    const ktxPrefsDep: boolean = this.form.get('ktxPrefsDep')?.value === true;
    const ktxI18nDep: boolean = this.form.get('ktxI18nDep')?.value === true;
    const ktxScene2dDep: boolean = this.form.get('ktxScene2dDep')?.value === true;
    const textraTypistDep: boolean = this.form.get('textraTypistDep')?.value === true;
    const freeTypistDep: boolean = this.form.get('freeTypistDep')?.value === true;
    const gdxControllers: boolean = this.form.get('gdxControllersDep')?.value === true;
    const desktopLauncher: boolean = this.form.get('desktopLauncher')?.value === true;
    const teaVmLauncher: boolean = this.form.get('teaVmLauncher')?.value === true;
    const serializationDep: boolean = this.form.get('kotlinxSerializationDep')?.value === true;
    const toolsDep: boolean = this.form.get('toolsDep')?.value === true;

    // Find the libs.versions.toml file
    for (const filePath in zip.files) {
      if (!filePath.endsWith('/gradle/libs.versions.toml') || zip.files[filePath].dir) {
        continue;
      }

      try {
        const content = await zip.files[filePath].async('text');

        const kotlinVersion = this.form.get('kotlinVersion')?.value || KOTLIN_DEFAULT_VERSION;

        // Update the jvmToolchainVersion
        let modifiedContent = content.replace(
          /jvmToolchainVersion\s*=\s*["'](\d+)["']/,
          `jvmToolchainVersion = "${javaVersion}"`
        );

        // Update the kotlinVersion in the version catalog
        modifiedContent = modifiedContent.replace(
          /kotlinVersion\s*=\s*['"][^'"]+['"]/,
          `kotlinVersion = "${kotlinVersion}"`
        );

        // keep GDX-AI ?
        if (!gdxAi) {
          modifiedContent = modifiedContent
            .split(LINE_ENDING)
            .filter(line =>
              !line.startsWith('gdxAi') &&
              !line.startsWith('# ai') &&
              !line.startsWith('aiBundle') &&
              !line.startsWith('ktxAi'))
            .join(LINE_ENDING);
        }

        // keep Fleks ECS ?
        if (!fleksDep) {
          modifiedContent = modifiedContent
            .split(LINE_ENDING)
            .filter(line =>
              !line.startsWith('fleks') &&
              !line.startsWith('# ecs'))
            .join(LINE_ENDING);
        }

        // keep Box2D ?
        if (!b2dDep) {
          modifiedContent = modifiedContent
            .split(LINE_ENDING)
            .filter(line =>
              !line.startsWith('gdxBox2d') &&
              !line.startsWith('# box2d') &&
              !line.startsWith('ktxBox2d') &&
              !line.startsWith('box2dBundle'))
            .join(LINE_ENDING);
        }

        // keep freetype ?
        if (!freetypeDep) {
          modifiedContent = modifiedContent
            .split(LINE_ENDING)
            .filter(line =>
              !line.startsWith('gdxFreetype') &&
              !line.startsWith('# freetype') &&
              !line.startsWith('ktxFreetype') &&
              !line.startsWith('gdxTeaVmFreetype') &&
              !line.startsWith('freetypeBundle'))
            .join(LINE_ENDING);
        }

        // keep ktx tiled ?
        if (!ktxTiledDep) {
          modifiedContent = modifiedContent
            .split(LINE_ENDING)
            .filter(line =>
              !line.startsWith('ktxTiled'))
            .join(LINE_ENDING);
        }

        // keep ktx preferences ?
        if (!ktxPrefsDep) {
          modifiedContent = modifiedContent
            .split(LINE_ENDING)
            .filter(line =>
              !line.startsWith('ktxPreferences'))
            .join(LINE_ENDING);
        }

        // keep ktx i18n ?
        if (!ktxI18nDep) {
          modifiedContent = modifiedContent
            .split(LINE_ENDING)
            .filter(line =>
              !line.startsWith('ktxI18n'))
            .join(LINE_ENDING);
        }

        // keep ktx scene2d ?
        if (!ktxScene2dDep) {
          modifiedContent = modifiedContent
            .split(LINE_ENDING)
            .filter(line =>
              !line.startsWith('ktxScene2d'))
            .join(LINE_ENDING);
          modifiedContent = modifiedContent.replace(', "ktxScene2d"', '');
        }

        // keep TextraTypist ? (FreeTypist already includes TextraTypist as transitive dependency)
        if (!textraTypistDep || freeTypistDep) {
          modifiedContent = modifiedContent
            .split(LINE_ENDING)
            .filter(line => !line.toLowerCase().includes('textratypist'))
            .join(LINE_ENDING);
        }

        // keep FreeTypist ?
        if (!freeTypistDep) {
          modifiedContent = modifiedContent
            .split(LINE_ENDING)
            .filter(line => !line.toLowerCase().includes('freetypist'))
            .join(LINE_ENDING);
        }

        // keep kotlinx serialization ?
        if (!serializationDep) {
          modifiedContent = modifiedContent
            .split(LINE_ENDING)
            .filter(line =>
              !line.startsWith('kotlinxSerialization') &&
              !line.startsWith('# serialization') &&
              !line.startsWith('kotlinSerialization'))
            .join(LINE_ENDING);
        }

        // keep gdx-tools ?
        if (!toolsDep) {
          modifiedContent = modifiedContent
            .split(LINE_ENDING)
            .filter(line => !line.startsWith('gdxTools'))
            .join(LINE_ENDING);
        }

        // keep gdx-controllers ?
        if (!gdxControllers) {
          modifiedContent = modifiedContent
            .split(LINE_ENDING)
            .filter(line =>
              !line.startsWith('gdxControllers') &&
              !line.startsWith('gdxTeaVmControllers') &&
              !line.startsWith('# gdx controllers'))
            .join(LINE_ENDING);
        }

        // remove other ktx extension comment if necessary
        if (!ktxTiledDep && !ktxPrefsDep && !ktxI18nDep) {
          modifiedContent = modifiedContent
            .split(LINE_ENDING)
            .filter(line =>
              !line.startsWith('# other ktx'))
            .join(LINE_ENDING);
        }

        // keep desktop launcher ?
        if (!desktopLauncher) {
          modifiedContent = modifiedContent
            .split(LINE_ENDING)
            .filter(line =>
              !line.startsWith('gdxBackendLwjgl3') &&
              !line.startsWith('gdxPlatform') &&
              !line.startsWith('construo') &&
              !line.startsWith('gdxControllersDesktop'))
            .join(LINE_ENDING);
        }

        // keep teavm launcher ?
        if (!teaVmLauncher) {
          modifiedContent = modifiedContent
            .split(LINE_ENDING)
            .filter(line =>
              !line.startsWith('gdxTeaVm') &&
              !line.startsWith('gdxBox2dGwt') &&
              !line.startsWith('teaVm') &&
              !line.startsWith('# teavm'))
            .join(LINE_ENDING);
        }

        // Update the file in the zip
        zip.file(filePath, modifiedContent);
      } catch (e) {
        throw new Error(`Error updating Java version in ${filePath}: ${e}`);
      }

      // file found and updated -> end loop
      return;
    }
  }

  private async updateDependencies(zip: JSZip, projectName: string) {
    const desktopLauncher: boolean = this.form.get('desktopLauncher')?.value === true;
    const teaVmLauncher: boolean = this.form.get('teaVmLauncher')?.value === true;
    const freeTypistDep: boolean = this.form.get('freeTypistDep')?.value === true;
    const toolsDep: boolean = this.form.get('toolsDep')?.value === true;

    const filesToRemove = [];

    for (const filePath in zip.files) {
      try {
        if (!toolsDep && filePath.includes('/tool/')) {
          filesToRemove.push(filePath);
          continue;
        }

        if (filePath === `${ROOT_FOLDER}build.gradle.kts`) {
          await this.updateRootBuildGradle(zip, filePath);
          continue;
        }

        if (filePath.endsWith('/core/build.gradle.kts')) {
          await this.updateCoreBuildGradle(zip, filePath)
          continue;
        }

        if (filePath.endsWith('/GameScreen.kt')) {
          await this.updateGameScreen(zip, filePath);
          continue;
        }

        if (!freeTypistDep && (filePath.endsWith('/assets/NovaMono-Regular.ttf') || filePath.endsWith('/assets/skin.json'))) {
          filesToRemove.push(filePath);
          continue;
        }

        if (filePath.endsWith('/settings.gradle.kts') && !filePath.includes('buildSrc') && !filePath.includes('build-logic')) {
          await this.updateRootSettingsGradle(zip, filePath, projectName)
          continue;
        }

        if (filePath.endsWith('/gradle.properties')) {
          await this.updateRootGradleProperties(zip, filePath);
          continue;
        }

        if (!desktopLauncher && filePath.includes('lwjgl3')) {
          filesToRemove.push(filePath);
          continue;
        } else if (desktopLauncher && filePath.endsWith('/lwjgl3/build.gradle.kts')) {
          await this.updateDesktopBuildGradle(zip, filePath, projectName)
          continue;
        } else if (desktopLauncher && filePath.endsWith('/Lwjgl3Launcher.kt')) {
          await this.updateLwjgl3Launcher(zip, filePath, projectName)
          continue;
        }

        if (!teaVmLauncher && filePath.includes('teavm')) {
          filesToRemove.push(filePath);
        } else if (teaVmLauncher && filePath.endsWith('/teavm/build.gradle.kts')) {
          await this.updateTeaVmBuildGradle(zip, filePath)
        } else if (teaVmLauncher && filePath.endsWith('/TeaVMLauncher.kt')) {
          await this.updateTeaVmLauncher(zip, filePath)
        }
      } catch (e) {
        throw new Error(`Error updating Java version in ${filePath}: ${e}`);
      }
    }

    for (let filePath of filesToRemove) {
      zip.remove(filePath);
    }
  }

  private async updateRootBuildGradle(zip: JSZip, filePath: string) {
    const kotlinxSerializationDep: boolean = this.form.get('kotlinxSerializationDep')?.value === true;

    let modifiedContent = await zip.files[filePath].async('text');

    if (!kotlinxSerializationDep) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.toLowerCase().includes('serialization'))
        .join(LINE_ENDING);
    }

    zip.file(filePath, modifiedContent);
  }

  private async updateCoreBuildGradle(zip: JSZip, filePath: string) {
    const gdxAi: boolean = this.form.get('gdxAiDep')?.value === true;
    const fleksDep: boolean = this.form.get('fleksDep')?.value === true;
    const b2dDep: boolean = this.form.get('b2dDep')?.value === true;
    const freetypeDep: boolean = this.form.get('freetypeDep')?.value === true;
    const ktxTiledDep: boolean = this.form.get('ktxTiledDep')?.value === true;
    const ktxPrefsDep: boolean = this.form.get('ktxPrefsDep')?.value === true;
    const ktxI18nDep: boolean = this.form.get('ktxI18nDep')?.value === true;
    const ktxScene2dDep: boolean = this.form.get('ktxScene2dDep')?.value === true;
    const textraTypistDep: boolean = this.form.get('textraTypistDep')?.value === true;
    const freeTypistDep: boolean = this.form.get('freeTypistDep')?.value === true;
    const serializationDep: boolean = this.form.get('kotlinxSerializationDep')?.value === true;
    const gdxControllers: boolean = this.form.get('gdxControllersDep')?.value === true;

    let modifiedContent = await zip.files[filePath].async('text');

    if (!gdxControllers) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.toLowerCase().includes('controllers'))
        .join(LINE_ENDING);
    }

    if (!b2dDep) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.includes('box2d'))
        .join(LINE_ENDING);
    }

    if (!freetypeDep) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.includes('freetype'))
        .join(LINE_ENDING);
    }

    if (!gdxAi) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.includes('aiBundle'))
        .join(LINE_ENDING);
    }

    if (!ktxTiledDep) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.includes('ktxTiled'))
        .join(LINE_ENDING);
    }

    if (!ktxPrefsDep) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.includes('ktxPreferences'))
        .join(LINE_ENDING);
    }

    if (!ktxI18nDep) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.includes('ktxI18n'))
        .join(LINE_ENDING);
    }

    if (!ktxScene2dDep) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.includes('ktxScene2d'))
        .join(LINE_ENDING);
    }

    if (!fleksDep) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.includes('fleks'))
        .join(LINE_ENDING);
    }

    // FreeTypist already includes TextraTypist as transitive dependency
    if (!textraTypistDep || freeTypistDep) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.toLowerCase().includes('textratypist'))
        .join(LINE_ENDING);
    }

    if (!freeTypistDep) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.toLowerCase().includes('freetypist'))
        .join(LINE_ENDING);
    }

    if (!serializationDep) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.toLowerCase().includes('serialization'))
        .join(LINE_ENDING);
    }

    zip.file(filePath, modifiedContent);
  }

  private async updateGameScreen(zip: JSZip, filePath: string) {
    const textraTypistDep: boolean = this.form.get('textraTypistDep')?.value === true;
    const freeTypistDep: boolean = this.form.get('freeTypistDep')?.value === true;

    const content = await zip.files[filePath].async('text');
    const lines = content.split(LINE_ENDING);
    const result: string[] = [];

    let inCreateSkin = false;
    let inCreateLabel = false;
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      // if both TextraTypist and FreeTypist are enabled then remove the commented out imports
      if (textraTypistDep && freeTypistDep && trimmed.startsWith('// import')) {
        i++;
        continue;
      }

      if (!textraTypistDep || !freeTypistDep) {
        // enable the normal scene2d Label import
        if (trimmed.startsWith('// import com.badlogic.gdx.scenes.scene2d.ui.Label')) {
          result.push(line.replace('// ', ''));
          i++;
          continue;
        }
      }

      if (!textraTypistDep) {
        // remove the TypingLabel import
        if (line.includes('com.github.tommyettinger.textra.TypingLabel')) {
          i++;
          continue;
        }
      }

      if (!freeTypistDep) {
        // enable the BitmapFont import
        if (trimmed.startsWith('// import com.badlogic.gdx.graphics.g2d.BitmapFont')) {
          result.push(line.replace('// ', ''));
          i++;
          continue;
        }

        // enable the textra Font and Styles imports unless TextraTypist is disabled as well
        if (trimmed.startsWith('// import com.github.tommyettinger.textra.Font') ||
          trimmed.startsWith('// import com.github.tommyettinger.textra.Styles')) {
          if (!textraTypistDep) {
            // both TextraTypist and FreeTypist are disabled -> remove the imports
            i++;
          } else {
            result.push(line.replace('// ', ''));
            i++;
          }
          continue;
        }

        // remove the FreeTypistSkin and toInternalFile imports
        if (line.includes('com.github.tommyettinger.freetypist.FreeTypistSkin') ||
          line.includes('ktx.assets.toInternalFile')) {
          i++;
          continue;
        }
      }

      if (trimmed.startsWith('private fun createSkin')) {
        inCreateSkin = true;
        inCreateLabel = false;
      } else if (trimmed.startsWith('private fun createLabel')) {
        inCreateLabel = true;
        inCreateSkin = false;
      } else if (trimmed.startsWith('override fun show')) {
        inCreateSkin = false;
        inCreateLabel = false;
      }

      // if both TextraTypist and FreeTypist are enabled then remove the commented out code in createSkin and createLabel
      if ((textraTypistDep && freeTypistDep) && (inCreateSkin || inCreateLabel) && trimmed.startsWith('//')) {
        i++;
        continue;
      }

      // in createSkin replace FreeTypistSkin usage with the normal scene2d skin
      if (inCreateSkin && !freeTypistDep) {
        if (trimmed.startsWith('return FreeTypistSkin')) {
          // skip the return line and the comment below it
          i += 2;
          continue;
        }

        if (trimmed.startsWith('// return Skin')) {
          // enable the normal scene2d skin lines
          result.push(line.replace('// ', ''));
          i++;
          result.push(lines[i].replace('// ', ''));
          i++;
          result.push(lines[i].replace('// ', ''));
          i++;
          if (textraTypistDep) {
            // the Styles.LabelStyle line is only used by TextraTypist
            result.push(lines[i].replace('// ', ''));
          }
          i++;
          result.push(lines[i].replace('// ', ''));
          i++;
          continue;
        }
      }

      // in createLabel replace TypingLabel usage with the normal scene2d Label
      if (inCreateLabel && !textraTypistDep) {
        if (trimmed.startsWith('return TypingLabel')) {
          // skip the TypingLabel block and the comment below it
          i += 4;
          continue;
        }

        if (trimmed.startsWith('// return Label')) {
          // enable the three normal Label lines
          result.push(line.replace('// ', ''));
          i++;
          result.push(lines[i].replace('// ', ''));
          i++;
          result.push(lines[i].replace('// ', ''));
          i++;
          continue;
        }
      }

      result.push(line);
      i++;
    }

    zip.file(filePath, result.join(LINE_ENDING));
  }

  private async updateRootSettingsGradle(zip: JSZip, filePath: string, projectName: string) {
    const fleksDep: boolean = this.form.get('fleksDep')?.value === true;
    const desktopLauncher: boolean = this.form.get('desktopLauncher')?.value === true;
    const teaVmLauncher: boolean = this.form.get('teaVmLauncher')?.value === true;
    const toolsDep: boolean = this.form.get('toolsDep')?.value === true;

    const content = await zip.files[filePath].async('text');
    let modifiedContent = content.replaceAll('gdx-template', projectName);

    if (!desktopLauncher) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.includes('lwjgl3'))
        .join(LINE_ENDING);
    }

    if (!teaVmLauncher) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.includes('teavm') &&
          !line.includes('TeaVM'))
        .join(LINE_ENDING);
    }

    if (!fleksDep) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.includes('Fleks') &&
          !line.includes('s01.oss.sonatype'))
        .join(LINE_ENDING);
    }

    if (!toolsDep) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.includes('include(":tool")'))
        .join(LINE_ENDING);
    }

    zip.file(filePath, modifiedContent);
  }

  private async updateRootGradleProperties(zip: JSZip, filePath: string) {
    const teaVmLauncher: boolean = this.form.get('teaVmLauncher')?.value === true;

    const content = await zip.files[filePath].async('text');
    if (teaVmLauncher) {
      // nothing to update because configuration-cache is disabled per default
      zip.file(filePath, content);
      return;
    }

    let modifiedContent = content.replaceAll("org.gradle.configuration-cache=false", "org.gradle.configuration-cache=true");
    zip.file(filePath, modifiedContent);
  }

  private async updateDesktopBuildGradle(zip: JSZip, filePath: string, projectName: string) {
    const b2dDep: boolean = this.form.get('b2dDep')?.value === true;
    const freetypeDep: boolean = this.form.get('freetypeDep')?.value === true;
    const gdxControllers: boolean = this.form.get('gdxControllersDep')?.value === true;

    let modifiedContent = await zip.files[filePath].async('text');

    if (!gdxControllers) {
      const lines = modifiedContent.split(LINE_ENDING);
      const newContent = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.toLowerCase().includes('controllers')) {
          continue;
        }

        newContent.push(line);
      }
      modifiedContent = newContent.join(LINE_ENDING);
    }

    modifiedContent = modifiedContent.replace('applicationName = "GdxGame"', `applicationName = "${projectName}"`);

    if (!b2dDep) {
      const lines = modifiedContent.split(LINE_ENDING);
      const newContent = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.includes('Box2d')) {
          continue;
        }

        newContent.push(line);
      }
      modifiedContent = newContent.join(LINE_ENDING);
    }

    if (!freetypeDep) {
      const lines = modifiedContent.split(LINE_ENDING);
      const newContent = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.includes('Freetype')) {
          continue;
        }

        newContent.push(line);
      }
      modifiedContent = newContent.join(LINE_ENDING);
    }

    zip.file(filePath, modifiedContent);
  }

  private async updateTeaVmBuildGradle(zip: JSZip, filePath: string) {
    const b2dDep: boolean = this.form.get('b2dDep')?.value === true;
    const freetypeDep: boolean = this.form.get('freetypeDep')?.value === true;
    const gdxControllers: boolean = this.form.get('gdxControllersDep')?.value === true;

    let modifiedContent = await zip.files[filePath].async('text');

    if (!gdxControllers) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.toLowerCase().includes('controllers'))
        .join(LINE_ENDING);
    }

    if (!b2dDep) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.includes('Box2d'))
        .join(LINE_ENDING);
    }

    if (!freetypeDep) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.toLowerCase().includes('freetype'))
        .join(LINE_ENDING);
    }

    zip.file(filePath, modifiedContent);
  }

  private async updateTeaVmLauncher(zip: JSZip, filePath: string) {
    const freetypeDep: boolean = this.form.get('freetypeDep')?.value === true;

    let modifiedContent = await zip.files[filePath].async('text');

    if (!freetypeDep) {
      modifiedContent = modifiedContent
        .split(LINE_ENDING)
        .filter(line => !line.includes('TeaAssetPreloadListener') &&
          !line.includes('freetype'))
        .join(LINE_ENDING);
    }

    zip.file(filePath, modifiedContent);
  }

  private async updateLwjgl3Launcher(zip: JSZip, filePath: string, projectName: string) {
    let modifiedContent = await zip.files[filePath].async('text');
    modifiedContent = modifiedContent.replace('setTitle("GdxGame")', `setTitle("${projectName}")`);
    zip.file(filePath, modifiedContent);
  }
}
