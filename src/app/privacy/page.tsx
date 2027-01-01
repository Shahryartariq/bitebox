import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata({
  title: "Privacy",
  description: "What Bitebox stores, what it sends to AI, and which third parties are involved.",
  path: "/privacy",
});

const analytics = Boolean(process.env.NEXT_PUBLIC_GA_ID);
const ads = Boolean(process.env.NEXT_PUBLIC_ADSENSE_CLIENT);

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 pt-10 sm:px-6">
      <h1 className="text-4xl sm:text-5xl">Privacy</h1>
      <div className="mt-8 space-y-5 text-lg [&_h2]:mt-10 [&_h2]:text-2xl [&_ul]:list-disc [&_ul]:pl-6">
        <p>Bitebox has no accounts and doesn&apos;t ask for your name or email.</p>
        <h2>Stored in your browser</h2>
        <ul>
          <li>
            Recipes you save, and the last 20 recipes AI wrote for you or you pasted in. A saved recipe imported from
            another site is kept whole, so it still opens if that site removes it.
          </li>
          <li>Your &ldquo;Use what I have&rdquo; ingredient list and your shopping list.</li>
          <li>Your notes on recipes, and how many times you&apos;ve made them.</li>
          <li>The last 12 recipes you opened. You can clear these on the home page.</li>
          <li>
            Where you are in a recipe you&apos;re cooking: amounts, ticks, swaps, the step you&apos;re on, running
            timers and your questions to the kitchen helper with its answers. These are dropped after a day.
          </li>
          <li>Your light or dark theme choice.</li>
        </ul>
        <p>
          These stay on your device and aren&apos;t sent to Bitebox, except what&apos;s needed when you search with your
          ingredients or ask AI. Clearing your browser data removes them.
        </p>
        <p>
          The backup you can download on the Saved page is a file on your device. It isn&apos;t sent to Bitebox, and
          restoring one reads it in your browser.
        </p>
        <h2>Sent to the server</h2>
        <ul>
          <li>
            Your searches and pasted links, to find and import recipes. Recipe text you paste is read in your browser
            and isn&apos;t sent, unless you ask the kitchen helper about that recipe.
          </li>
          <li>
            A recipe you share by link travels inside the link itself. Bitebox doesn&apos;t store it; whoever opens the
            link gets their own copy.
          </li>
          <li>
            Questions to the kitchen helper, together with the recipe, which are sent to Google&apos;s Gemini API to
            write an answer. Don&apos;t type personal details into questions.
          </li>
          <li>
            To stop abuse, the server counts requests per visitor using a one-way hash of your IP address that changes
            every day. The raw address isn&apos;t stored.
          </li>
        </ul>
        <h2>Third parties</h2>
        <ul>
          <li>
            Recipe photos load from TheMealDB and Unsplash, or from the publisher&apos;s site for imported recipes.
          </li>
          <li>The site is hosted on Vercel.</li>
          {analytics ? <li>Google Analytics measures page views to help improve the site.</li> : null}
          {ads ? (
            <li>
              Google AdSense shows ads and may use cookies to do so. You can manage ad personalisation at{" "}
              <a href="https://adssettings.google.com" className="underline" rel="noopener">
                adssettings.google.com
              </a>
              .
            </li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}
