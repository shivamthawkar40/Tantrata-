import {
  ApplicationConfig,
  LOCALE_ID,
  provideBrowserGlobalErrorListeners,
  provideAppInitializer,
  inject,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { providePrimeNG } from 'primeng/config';
import { ConfirmationService, MessageService } from 'primeng/api';
import { definePreset } from '@primeng/themes';
import Aura from '@primeng/themes/aura';

import { routes } from './app.routes';
import { authInterceptor } from './interceptors/auth.interceptor';
import { AuthService } from './services/auth.service';

const TantrataTheme = definePreset(Aura, {
  semantic: {
    primary: {
      50: '#F0FDFA',
      100: '#CCFBF1',
      200: '#99F6E4',
      300: '#5EEAD4',
      400: '#38B2AC',
      500: '#1CA99F',
      600: '#178F87',
      700: '#137771',
      800: '#115E59',
      900: '#134E4A',
      950: '#042F2E',
    },
    focusRing: {
      width: '2px',
      style: 'solid',
      color: 'rgba(28, 169, 159, 0.35)',
      offset: '0',
    },
    colorScheme: {
      light: {
        surface: {
          0: '#FFFFFF',
          50: '#F7FAFA',
          100: '#F4FBFB',
          200: '#E5ECEC',
          300: '#D2DFDF',
          400: '#94A3B8',
          500: '#64748B',
          600: '#475569',
          700: '#334155',
          800: '#1E293B',
          900: '#0F172A',
          950: '#020617',
        },
        primary: {
          color: '#1CA99F',
          contrastColor: '#FFFFFF',
          hoverColor: '#178F87',
          activeColor: '#137771',
        },
        highlight: {
          background: '#E6F7F5',
          focusBackground: '#CCF2EE',
          color: '#0F766E',
          focusColor: '#0F766E',
        },
        formField: {
          background: '#FFFFFF',
          disabledBackground: '#F4FBFB',
          filledBackground: '#F7FAFA',
          filledHoverBackground: '#EEF6F6',
          filledFocusBackground: '#FFFFFF',
          borderColor: '#DCE6E6',
          hoverBorderColor: '#38B2AC',
          focusBorderColor: '#1CA99F',
          invalidBorderColor: '#DC2626',
          color: '#1E293B',
          disabledColor: '#94A3B8',
          placeholderColor: '#94A3B8',
          invalidPlaceholderColor: '#DC2626',
          iconColor: '#64748B',
        },
        text: {
          color: '#1E293B',
          hoverColor: '#0F172A',
          mutedColor: '#64748B',
          hoverMutedColor: '#1E293B',
        },
        content: {
          background: '#FFFFFF',
          hoverBackground: '#F1F8F8',
          borderColor: '#E5ECEC',
          color: '#1E293B',
          hoverColor: '#0F172A',
        },
        overlay: {
          select: {
            background: '#FFFFFF',
            borderColor: '#E5ECEC',
            color: '#1E293B',
          },
          popover: {
            background: '#FFFFFF',
            borderColor: '#E5ECEC',
            color: '#1E293B',
          },
          modal: {
            background: '#FFFFFF',
            borderColor: '#E5ECEC',
            color: '#1E293B',
          },
        },
        list: {
          option: {
            focusBackground: '#EDF7F6',
            selectedBackground: '#E0F5F3',
            selectedFocusBackground: '#CCF2EE',
            color: '#334155',
            focusColor: '#0F766E',
            selectedColor: '#0F766E',
            selectedFocusColor: '#0F766E',
          },
        },
        navigation: {
          item: {
            focusBackground: '#EDF7F6',
            activeBackground: '#1CA99F',
            color: '#64748B',
            focusColor: '#0F766E',
            activeColor: '#FFFFFF',
            icon: {
              color: '#64748B',
              focusColor: '#0F766E',
              activeColor: '#FFFFFF',
            },
          },
        },
      },
    },
  },
});

export const appConfig: ApplicationConfig = {
  providers: [
    { provide: LOCALE_ID, useValue: 'en-IN' },
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptors([authInterceptor])),
    MessageService,
    ConfirmationService,
    provideAppInitializer(() => {
      const auth = inject(AuthService);
      return auth.initializeSession();
    }),
    providePrimeNG({
      theme: {
        preset: TantrataTheme,
        options: {
          darkModeSelector: false,
        },
      },
    }),
  ],
};
