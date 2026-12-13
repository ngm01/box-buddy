<template>
  <div class="privacy-page q-pa-md">
    <div class="text-h4 q-mb-xs">Privacy Policy</div>
    <div class="text-caption text-grey-7 q-mb-lg">Last updated {{ LAST_UPDATED }}</div>

    <p>
      Box Buddy helps you keep track of what's in your storage boxes. This policy explains what we
      collect, why, who we share it with, and how to delete it. We don't sell your data, and we
      don't use it for advertising.
    </p>

    <div class="text-h6 q-mt-lg q-mb-sm">What we collect</div>
    <ul>
      <li>
        <strong>Account details:</strong> your email address, password (stored hashed, never in
        plain text) and display name.
      </li>
      <li>
        <strong>Your boxes and items:</strong> box names, locations, item names, tags, notes and any
        photos you add.
      </li>
      <li><strong>Scan photos:</strong> photos you take or choose to identify items with AI.</li>
      <li>
        <strong>Credits and purchases:</strong> your credit balance and a record of credit purchases
        and spending. We don't see or store your card details.
      </li>
    </ul>
    <p>We don't use analytics or advertising trackers, and we don't collect your location.</p>

    <div class="text-h6 q-mt-lg q-mb-sm">How we use it</div>
    <ul>
      <li>To run the app: store your boxes, show them to you and sign you in.</li>
      <li>To identify the items in your scan photos.</li>
      <li>To sell and track credits.</li>
      <li>To email you about your account, such as sign-up confirmation and password resets.</li>
    </ul>

    <div class="text-h6 q-mt-lg q-mb-sm">Who we share it with</div>
    <p>We use these services to run Box Buddy. Each receives only what it needs:</p>
    <ul>
      <li><strong>Supabase:</strong> hosts our database, sign-in and stored photos.</li>
      <li>
        <strong>Amazon Web Services:</strong> runs our servers and briefly stores scan photos.
      </li>
      <li>
        <strong>OpenAI:</strong> receives each scan photo to identify the items in it. OpenAI
        doesn't use data sent through its API to train its models.
      </li>
      <li>
        <strong>Stripe</strong> (web) and <strong>Apple</strong> with
        <strong>RevenueCat</strong> (iPhone): process credit purchases. They handle your payment
        details under their own privacy policies.
      </li>
    </ul>
    <p>We may also disclose information if the law requires it.</p>

    <div class="text-h6 q-mt-lg q-mb-sm">Who can see your boxes</div>
    <p>
      Boxes are private by default. If you make a box public, anyone signed in to Box Buddy can see
      it and its items. Anyone who scans a printed label of a private box sees nothing unless they
      are signed in as you.
    </p>

    <div class="text-h6 q-mt-lg q-mb-sm">How long we keep it</div>
    <ul>
      <li>Scan photos are deleted from our upload storage within one day.</li>
      <li>Everything else is kept until you delete it or delete your account.</li>
    </ul>

    <div class="text-h6 q-mt-lg q-mb-sm">Your choices</div>
    <ul>
      <li>Edit or delete any box, item or photo in the app.</li>
      <li>
        Delete your account under <strong>Account → Delete account</strong>. This permanently
        deletes your boxes, items, photos and remaining credits.
      </li>
      <li>Email us to ask for a copy of your data, or for any other privacy request.</li>
    </ul>

    <div class="text-h6 q-mt-lg q-mb-sm">Children</div>
    <p>
      Box Buddy isn't intended for children under 13, and we don't knowingly collect their data.
    </p>

    <div class="text-h6 q-mt-lg q-mb-sm">Changes</div>
    <p>
      If we change this policy, we'll update the date at the top. We'll tell you in the app or by
      email before a significant change takes effect.
    </p>

    <div class="text-h6 q-mt-lg q-mb-sm">Contact</div>
    <p>
      Questions or requests:
      <a :href="`mailto:${CONTACT_EMAIL}`" class="text-primary">{{ CONTACT_EMAIL }}</a>
    </p>

    <div class="q-mt-xl q-mb-lg text-center">
      <q-btn flat color="primary" label="Back" @click="goBack" />
    </div>
  </div>
</template>

<script setup>
import { useRouter } from 'vue-router'

const LAST_UPDATED = 'December 13, 2026'
const CONTACT_EMAIL = 'hello@boxbuddy.io'

const router = useRouter()

// Opened from the sign-up or account page, or directly (App Store link).
const goBack = () => {
  if (window.history.state?.back) router.back()
  else router.push('/')
}
</script>

<style lang="scss" scoped>
.privacy-page {
  max-width: 700px;
  margin: 0 auto;
}
</style>
