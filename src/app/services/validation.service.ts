import {Service} from '@angular/core';
import {AbstractControl, ValidationErrors} from '@angular/forms';

@Service()
export class ValidationService {
  noSpacesValidator(control: AbstractControl): ValidationErrors | null {
    const value = control.value;
    if (value === null || value === undefined || value === '') {
      return null;
    }

    if (/\s/.test(value)) {
      return {containsSpaces: true};
    }

    return null;
  }

  packageNameValidator(control: AbstractControl): ValidationErrors | null {
    const value = control.value;
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const packageRegex = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;
    if (!packageRegex.test(value)) {
      return {invalidPackageName: true};
    }

    return null;
  }

  integerValidator(control: AbstractControl): ValidationErrors | null {
    const value = control.value;
    if (value === null || value === undefined || value === '') {
      return null;
    }

    if (!Number.isInteger(value)) {
      return {notAnInteger: true};
    }

    return null;
  }

  validFilenameValidator(control: AbstractControl): ValidationErrors | null {
    const value = control.value;
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const invalidChars = /[<>:"\/\\|?*\x00-\x1F]/;
    if (invalidChars.test(value)) {
      return {invalidFilename: true};
    }

    if (value.trim() === '') {
      return {blankFilename: true};
    }

    return null;
  }

  validKotlinVersionValidator(control: AbstractControl): ValidationErrors | null {
    const value = control.value;
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const versionRegex = /^\d+\.\d+(?:\.\d+)?(?:-(?:m\d+|alpha|beta|rc|eap)\d*)?$/i
    if (!versionRegex.test(value)) {
      return {invalidKotlinVersion: true};
    }

    return null;
  }

  errorHint(control: AbstractControl): string {
    const errors = control.errors;
    if (!errors) {
      return '';
    }

    if (errors['required']) {
      return 'This field is mandatory';
    } else if (errors['min']) {
      return 'Value must be greater than ' + errors['min'].min;
    } else if (errors['notAnInteger']) {
      return 'Value must be an integer';
    } else if (errors['minLength']) {
      return 'Value must be at least ' + errors['minLength'] + " characters long";
    } else if (errors['invalidFilename']) {
      return 'Value is not a valid file name. Cannot contain: < > : " / \\ | ? *';
    } else if (errors['blankFilename']) {
      return 'File name cannot be empty';
    } else if (errors['containsSpaces']) {
      return 'Value cannot contain spaces';
    } else if (errors['invalidPackageName']) {
      return 'Value is not a valid package name. Format should be: com.example.myapp';
    } else if (errors['invalidDirections']) {
      return errors['invalidDirections'];
    } else if (errors['invalidKotlinVersion']) {
      return "Value is not a valid Kotlin version";
    }

    return 'Unknown error';
  }
}
