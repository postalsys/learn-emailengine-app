import {type ReactNode} from 'react';
import Head from '@docusaurus/Head';
import {useDoc} from '@docusaurus/plugin-content-docs/client';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';

type Crumb = {label: string; href?: string};

/**
 * BreadcrumbList for search engines, replacing the one of the classic theme, which has two
 * faults here: it links index pages with a trailing slash, an address GitHub Pages answers with
 * the 404 page (trailingSlash is false), and it writes an empty list for a page outside the
 * sidebar. This one starts at the docs overview, uses canonical addresses, always ends at the
 * page itself, and is left out where there is no trail to describe.
 */
export default function DocBreadcrumbsStructuredData({
  breadcrumbs,
}: {
  breadcrumbs: Crumb[];
}): ReactNode {
  const {siteConfig} = useDocusaurusContext();
  const {metadata} = useDoc();

  const address = (href: string) =>
    siteConfig.url + (href.replace(/\/+$/, '') || '/');
  const trail = [{name: 'Documentation', item: address('/docs')}];
  const add = (name: string, href: string) => {
    if (!trail.some(({item}) => item === address(href))) {
      trail.push({name, item: address(href)});
    }
  };
  breadcrumbs.forEach(({label, href}) => href && add(label, href));
  add(metadata.title, metadata.permalink);

  if (trail.length < 2) {
    return null;
  }
  return (
    <Head>
      <script type="application/ld+json">
        {JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: trail.map((entry, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            ...entry,
          })),
        })}
      </script>
    </Head>
  );
}
