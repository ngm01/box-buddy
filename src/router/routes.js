const routes = [
  {
    path: '/',
    component: () => import('layouts/MainLayout.vue'),
    children: [
      { path: '', component: () => import('src/pages/BoxListPage.vue') },
      { path: '/boxes', component: () => import('src/pages/BoxListPage.vue') },
      {
        path: '/boxes/:display_name/:box_name',
        component: () => import('src/pages/BoxDetailPage.vue'),
      },
      {
        // Printed QR labels (see getBoxQrValue); forwards to the box's page.
        path: '/b/:short_id',
        component: () => import('src/pages/BoxShortLinkPage.vue'),
      },
      {
        path: '/account',
        component: () => import('src/pages/AccountPage.vue'),
        meta: { title: 'Account' },
      },
      {
        path: '/purchase/success',
        component: () => import('src/pages/PurchaseResultPage.vue'),
      },
      {
        path: '/purchase/cancel',
        component: () => import('src/pages/PurchaseResultPage.vue'),
      },
    ],
    meta: { requiresAuth: true },
  },
  {
    // Full-screen camera view, so it sits outside MainLayout's header and bottom nav.
    path: '/scan',
    component: () => import('src/pages/ScanPage.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/login',
    component: () => import('pages/LoginPage.vue'),
  },
  {
    path: '/signup',
    component: () => import('pages/SignUpPage.vue'),
  },
  {
    path: '/signup-success',
    component: () => import('pages/SignUpSuccessPage.vue'),
  },

  {
    // Public: the App Store listing links here.
    path: '/privacy',
    component: () => import('pages/PrivacyPage.vue'),
    meta: { title: 'Privacy Policy' },
  },
  {
    path: '/forgot-password',
    component: () => import('pages/ForgotPasswordPage.vue'),
  },
  {
    path: '/reset-password',
    component: () => import('pages/ResetPasswordPage.vue'),
  },

  // Always leave this as last one,
  // but you can also remove it
  {
    path: '/:catchAll(.*)*',
    component: () => import('pages/ErrorNotFound.vue'),
  },
]

export default routes
