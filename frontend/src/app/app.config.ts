import { ApplicationConfig, provideBrowserGlobalErrorListeners, provideAppInitializer, inject } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { definePreset } from '@primeng/themes';
import Aura from '@primeng/themes/aura';

import { routes } from './app.routes';
import { authInterceptor } from './interceptors/auth.interceptor';
import { AuthService } from './services/auth.service';

const TantrataTheme = definePreset(Aura, {
  semantic: {
    primary: {
      50: '#F5F1EC',
      100: '#EBE4DC',
      200: '#D8CFC6',
      300: '#C8A97E',
      400: '#9E7C4E',
      500: '#7A746E',
      600: '#4A4641',
      700: '#2E2D2A',
      800: '#232321',
      900: '#1E1E1C',
      950: '#191917',
    },
    focusRing: {
      width: '2px',
      style: 'solid',
      color: 'rgba(200, 169, 126, 0.45)',
      offset: '0',
    },
    colorScheme: {
      light: {
        surface: {
          0: '#F5F1EC',
          50: '#F2ECE5',
          100: '#EBE4DC',
          200: '#D8CFC6',
          300: '#C6BAB0',
          400: '#A0968C',
          500: '#7A746E',
          600: '#5A544E',
          700: '#3D3B37',
          800: '#2E2D2A',
          900: '#232321',
          950: '#1C1C1A',
        },
        primary: {
          color: '#232321',
          contrastColor: '#EBE4DC',
          hoverColor: '#33322E',
          activeColor: '#1C1C1A',
        },
        highlight: {
          background: '#E5D6BF',
          focusBackground: '#D9C4A3',
          color: '#232321',
          focusColor: '#232321',
        },
        formField: {
          background: '#F5F1EC',
          disabledBackground: '#EBE4DC',
          filledBackground: '#EBE4DC',
          filledHoverBackground: '#E2D9CE',
          filledFocusBackground: '#F5F1EC',
          borderColor: '#D8CFC6',
          hoverBorderColor: '#C8A97E',
          focusBorderColor: '#232321',
          invalidBorderColor: '#9E3A2F',
          color: '#232321',
          disabledColor: '#7A746E',
          placeholderColor: '#8C857E',
          invalidPlaceholderColor: '#9E3A2F',
          iconColor: '#7A746E',
        },
        text: {
          color: '#232321',
          hoverColor: '#1C1C1A',
          mutedColor: '#7A746E',
          hoverMutedColor: '#232321',
        },
        content: {
          background: '#F5F1EC',
          hoverBackground: '#E6DDD2',
          borderColor: '#D8CFC6',
          color: '#232321',
          hoverColor: '#1C1C1A',
        },
        overlay: {
          select: {
            background: '#F5F1EC',
            borderColor: '#D8CFC6',
            color: '#232321',
          },
          popover: {
            background: '#F5F1EC',
            borderColor: '#D8CFC6',
            color: '#232321',
          },
          modal: {
            background: '#F5F1EC',
            borderColor: '#D8CFC6',
            color: '#232321',
          },
        },
        list: {
          option: {
            focusBackground: '#E6DDD2',
            selectedBackground: '#E5D6BF',
            selectedFocusBackground: '#D9C4A3',
            color: '#4A4641',
            focusColor: '#232321',
            selectedColor: '#232321',
            selectedFocusColor: '#232321',
          },
        },
        navigation: {
          item: {
            focusBackground: '#E6DDD2',
            activeBackground: '#232321',
            color: '#7A746E',
            focusColor: '#232321',
            activeColor: '#EBE4DC',
            icon: {
              color: '#7A746E',
              focusColor: '#232321',
              activeColor: '#EBE4DC',
            },
          },
        },
      },
    },
  },
});

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptors([authInterceptor])),
    MessageService,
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
