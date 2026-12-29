import {ChangeDetectionStrategy, Component, signal} from '@angular/core';
import {FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators} from '@angular/forms';
import {CropOptions, Jimp} from 'jimp';
import JSZip from 'jszip';
import {ErrorAlertComponent} from '../error-alert/error-alert.component';
import {DownloadService} from '../../services/download.service';
import {SheetOptimizerService} from '../../services/sheet-optimizer.service';
import {ValidationService} from '../../services/validation.service';
import {FormFieldComponent} from '../form-field/form-field.component';
import {DropZoneComponent} from '../drop-zone/drop-zone.component';
import {ImagePreviewComponent, Zoom} from '../image-preview/image-preview.component';

@Component({
  selector: 'app-image-split',
  imports: [
    FormsModule,
    ReactiveFormsModule,
    ErrorAlertComponent,
    FormFieldComponent,
    DropZoneComponent,
    ImagePreviewComponent
  ],
  templateUrl: './image-split.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './image-split.component.css'
})
export class ImageSplitComponent {
  selectedImage = signal<string | null>(null);
  splitTiles = signal<string[]>([]);
  errorDetails = signal<string | null>(null);
  genTilesX = signal<number>(0);
  originalZoom = signal<Zoom>(1);

  splitModeOptions: string[] = ['num tiles', 'size'];

  form: FormGroup;

  get tilesBaseFileName(): string {
    return this.form.get('tilesBaseFileName')?.value || 'Tile';
  }

  get splitMode(): string {
    return this.form.get('splitMode')?.value || 'num tiles';
  }

  get numTilesX(): number {
    return this.form.get('numTilesX')?.value || 4;
  }

  get numTilesY(): number {
    return this.form.get('numTilesY')?.value || 4;
  }

  get tileSizeWidth(): number {
    return this.form.get('tileSizeWidth')?.value || 32;
  }

  get tileSizeHeight(): number {
    return this.form.get('tileSizeHeight')?.value || 32;
  }

  get ignoreFirstN(): number {
    return this.form.get('ignoreFirstN')?.value || 0;
  }

  get ignoreLastN(): number {
    return this.form.get('ignoreLastN')?.value || 0;
  }

  get optimize(): boolean {
    return this.form.get('optimize')?.value || false;
  }

  constructor(
    private fb: FormBuilder,
    private downloadService: DownloadService,
    private sheetOptimizerService: SheetOptimizerService,
    private validationService: ValidationService
  ) {
    this.form = this.fb.group({
      splitMode: ['num tiles', [Validators.required]],
      numTilesX: [4, [Validators.required, Validators.min(1), this.validationService.integerValidator]],
      numTilesY: [4, [Validators.required, Validators.min(1), this.validationService.integerValidator]],
      tileSizeWidth: [32, [Validators.required, Validators.min(1), this.validationService.integerValidator]],
      tileSizeHeight: [32, [Validators.required, Validators.min(1), this.validationService.integerValidator]],
      ignoreFirstN: [0, [this.validationService.integerValidator]],
      ignoreLastN: [0, [this.validationService.integerValidator]],
      tilesBaseFileName: ['Tile', [Validators.required, Validators.minLength(1), this.validationService.validFilenameValidator]],
      optimize: [false]
    });
  }


  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!(input.files && input.files.length > 0)) {
      return;
    }
    this.loadImageFile(input.files[0]);
    input.value = '';
  }

  loadImageFile(file: File): void {
    const reader = new FileReader();
    reader.onload = () => {
      this.selectedImage.set(reader.result as string);
      this.splitTiles.set([]);
      this.errorDetails.set(null);
    };
    reader.readAsDataURL(file);
  }

  async splitImage(): Promise<void> {
    this.errorDetails.set(null);
    const selectedImage = this.selectedImage();
    if (!selectedImage) {
      console.warn("No image has been selected to split.");
      this.splitTiles.set([]);
      return;
    }

    try {
      const image = await Jimp.read(selectedImage);

      let tileW: number;
      let tileH: number;
      let numTilesX: number;
      let numTilesY: number;

      if (this.splitMode === 'num tiles') {
        numTilesX = this.numTilesX;
        numTilesY = this.numTilesY;
        tileW = Math.floor(image.bitmap.width / numTilesX);
        tileH = Math.floor(image.bitmap.height / numTilesY);
      } else {
        tileW = this.tileSizeWidth;
        tileH = this.tileSizeHeight;
        numTilesX = Math.floor(image.bitmap.width / tileW);
        numTilesY = Math.floor(image.bitmap.height / tileH);
      }

      this.genTilesX.set(numTilesX);

      let splitSource = image;
      if (this.optimize) {
        const optimized = this.sheetOptimizerService.optimize(image, numTilesX, numTilesY);
        splitSource = optimized.image;
        tileW = optimized.tileWidth;
        tileH = optimized.tileHeight;
      }

      const totalTiles = numTilesX * numTilesY;

      this.splitTiles.set([]);

      const startTileIndex = this.ignoreFirstN;
      const endTileIndex = totalTiles - this.ignoreLastN;

      for (let y = 0; y < numTilesY; y++) {
        for (let x = 0; x < numTilesX; x++) {
          const tileIndex = y * numTilesX + x;

          if (tileIndex < startTileIndex || tileIndex >= endTileIndex) {
            continue;
          }

          const options: CropOptions = {
            x: x * tileW,
            y: y * tileH,
            w: tileW,
            h: tileH
          }
          const tile = splitSource.clone().crop(options);

          const buffer = await tile.getBuffer("image/png");
          const base64String = buffer.toString('base64');
          const dataUrl = `data:image/png;base64,${base64String}`;

          this.splitTiles.update(tiles => [...tiles, dataUrl]);
        }
      }
    } catch (error) {
      console.error('Error during image splitting:', error);
      this.splitTiles.set([]);
      if (error instanceof Error) {
        this.errorDetails.set(error.message);
      } else {
        this.errorDetails.set(String(error));
      }
    }
  }

  async downloadSplitTiles(): Promise<void> {
    if (this.splitTiles().length === 0 || this.form.invalid) {
      console.warn('No split tiles available to download or form is invalid.');
      return;
    }

    try {
      const zip = new JSZip();

      const splitTiles = this.splitTiles();
      for (let i = 0; i < splitTiles.length; i++) {
        const dataUrl = splitTiles[i];
        const base64Data = dataUrl.split(',')[1];
        const binaryData = atob(base64Data);

        const bytes = new Uint8Array(binaryData.length);
        for (let j = 0; j < binaryData.length; j++) {
          bytes[j] = binaryData.charCodeAt(j);
        }

        zip.file(`${this.tilesBaseFileName}_${i.toString().padStart(2, '0')}.png`, bytes);
      }

      const filename = `${this.tilesBaseFileName}.zip`;
      const zipBlob = await zip.generateAsync({type: 'blob'});

      await this.downloadService.downloadZip(zipBlob, filename);
    } catch (error) {
      console.error('Error creating zip file:', error);
      if (error instanceof Error) {
        this.errorDetails.set(error.message);
      } else {
        this.errorDetails.set(String(error));
      }
    }
  }
}
