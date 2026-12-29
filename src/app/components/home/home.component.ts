import {ChangeDetectionStrategy, Component} from '@angular/core';
import {RouterLink} from '@angular/router';

interface Tool {
  path: string;
  title: string;
  description: string;
  external?: boolean;
}

@Component({
  selector: 'app-home',
  imports: [RouterLink],
  templateUrl: './home.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './home.component.css'
})
export class HomeComponent {
  tools: Tool[] = [
    {
      path: '/tile-extruder',
      title: 'Tileset Extruder',
      description: 'Add padding around each tile in your tileset to prevent texture bleeding.'
    },
    {
      path: '/image-split',
      title: 'Spritesheet Splitter',
      description: 'Split a spritesheet into individual tiles by count or by tile size.'
    },
    {
      path: '/image-combine',
      title: 'Image Combiner',
      description: 'Combine multiple images into a single grid layout.'
    },
    {
      path: '/sheet-optimizer',
      title: 'Sheet Optimizer',
      description: 'Trim transparent borders and extract aligned frames from one or many spritesheets of a character.'
    },
    {
      path: '/gradle-kotlin-template',
      title: 'Gradle Kotlin Template',
      description: 'Generate a modern Gradle Kotlin DSL template for LibGDX Kotlin projects.'
    },
    {
      path: 'https://github.com/Quillraven/kfg-editor',
      title: 'kfg-editor',
      description: 'A type-safe desktop config editor for 2D pixel-art games. Edit animations, hitboxes and other values of your Kotlin config classes.',
      external: true
    }
  ];
}