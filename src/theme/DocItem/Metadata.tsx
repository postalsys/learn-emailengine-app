import {type ReactNode} from 'react';
import Head from '@docusaurus/Head';
import {useDoc} from '@docusaurus/plugin-content-docs/client';
import Metadata from '@theme-original/DocItem/Metadata';

/**
 * Names the Markdown copy of the page, which scripts/llms-txt-plugin.js writes beside it, so a
 * tool that prefers Markdown over HTML can find it from the page itself.
 */
export default function DocItemMetadata(): ReactNode {
  const {metadata} = useDoc();
  return (
    <>
      <Metadata />
      <Head>
        <link
          rel="alternate"
          type="text/markdown"
          href={`${metadata.permalink.replace(/\/+$/, '')}.md`}
        />
      </Head>
    </>
  );
}
