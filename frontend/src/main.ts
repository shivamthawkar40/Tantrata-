import { bootstrapApplication } from '@angular/platform-browser';
import { registerLocaleData } from '@angular/common';
import localeIn from '@angular/common/locales/en-IN';
import { appConfig } from './app/app.config';
import { App } from './app/app';

registerLocaleData(localeIn, 'en-IN');

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
