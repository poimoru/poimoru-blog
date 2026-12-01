require 'cgi'
require 'fileutils'
require 'json'
require 'nokogiri'
require 'open3'

Dir.chdir(File.expand_path('..', __dir__))
check = ARGV.delete('--check')
preview = ARGV.delete('--preview')
abort 'Usage: ruby scripts/build-articles.rb [--check | --preview]' if !ARGV.empty? || (check && preview)

origin = 'https://poimoru-blog.satorunaoi0731.workers.dev'
source = 'content/articles'
pages = JSON.parse(File.read("#{source}/pages.json"))
chrome, status = Open3.capture2('node', '-e', <<~JS)
  const { header, footer, profile } = require('./scripts/sync-site-chrome.cjs');
  const { allStories, articleUrl, imageUrl } = require('./assets/stories.js');
  process.stdout.write(JSON.stringify({ header: header(false, false), footer, profile,
    routes: Object.fromEntries(allStories.map(([id]) => [id, [articleUrl(id), imageUrl(id)]])) }));
JS
abort 'Could not load shared site settings' unless status.success?
chrome = JSON.parse(chrome)
template = File.read('scripts/article-template.html')
variants = {
  'introduction' => ['torima-intro-toc', []],
  'torima-introduction' => ['torima-intro-toc', ['torima-introduction']],
  'research' => ['torima-toc', ['torima-download']]
}
out = preview ? 'previews' : 'articles'
FileUtils.mkdir_p(out) if preview
stale = []

pages.each do |slug, page|
  abort "Invalid article URL: #{slug}" unless /\A[a-z0-9]+(?:-[a-z0-9]+)+\z/.match?(slug)
  route, image = chrome.fetch('routes').fetch(slug)
  url = origin + route
  abort "#{slug}: missing share image #{image}" unless File.file?(image.delete_prefix('/'))
  %w[title description coverAlt breadcrumb].each { |key| abort "#{slug}: missing #{key}" if page.fetch(key).strip.empty? }
  toc, extra_styles = variants.fetch(page.fetch('kind'))
  doc = Nokogiri::HTML(template)
  doc.at_css('title').content = page.fetch('title')
  doc.at_css('meta[name=description]')['content'] = page.fetch('description')
  doc.at_css('.article-header h1').content = page.fetch('title')
  byline = doc.at_css('.article-meta-bar')
  page['byline'].to_s.empty? ? byline.remove : byline.content = page.fetch('byline')
  doc.at_css('header.site-header').replace(chrome.fetch('header'))
  doc.at_css('footer.site-footer').replace(chrome.fetch('footer'))
  doc.at_css('.author-social').replace(chrome.fetch('profile'))
  doc.at_css('.breadcrumb').inner_html = '<a href="/">トップ</a><span>›</span>' + CGI.escapeHTML(page.fetch('breadcrumb'))
  body = Nokogiri::HTML.fragment(File.read("#{source}/#{slug}.body.html"))
  abort "#{slug}: shared layout or scripts in article body" unless body.css('header.site-header, footer.site-footer, .article-cover, script, style, link[rel=stylesheet]').empty?
  body.css('aside.voice').each { |note| note['role'] = 'note' }
  doc.at_css('.article-content').inner_html = body.to_html
  cover = Nokogiri::XML::Node.new('img', doc)
  { src: image, alt: page.fetch('coverAlt'), class: 'article-cover', width: '1200', height: '630' }.each { |key, value| cover[key.to_s] = value }
  doc.at_css('.article-header').add_child(cover)
  head = doc.at_css('head')
  ([toc] + extra_styles).each { |style| head.add_child(%(<link rel="stylesheet" href="/assets/#{style}.css">)) }
  head.add_child('<link rel="stylesheet" href="/assets/article-components.css?v=2">')
  if preview
    head.add_child('<meta name="robots" content="noindex,nofollow">')
  else
    head.add_child(%(<link rel="canonical" href="#{url}">))
    {
      'og:type' => 'article', 'og:title' => page.fetch('title'), 'og:description' => page.fetch('description'),
      'og:url' => url, 'og:image' => origin + image, 'og:image:alt' => page.fetch('coverAlt'),
      'og:site_name' => '歩いてモルディブへ行く男'
    }.each { |name, value| head.add_child(%(<meta property="#{name}" content="#{CGI.escapeHTML(value)}">)) }
    head.add_child('<meta name="twitter:card" content="summary_large_image">')
    data = { '@context' => 'https://schema.org', '@type' => 'Article', headline: page.fetch('title'),
             description: page.fetch('description'), mainEntityOfPage: url, image: origin + image,
             inLanguage: 'ja', author: { '@type' => 'Person', name: 'ポイモル' } }
    %w[datePublished dateModified].each { |key| data[key] = page[key] if page.key?(key) }
    head.add_child(%(<script type="application/ld+json">#{JSON.generate(data).gsub('<', '\\u003c')}</script>))
  end
  doc.at_css('body').add_child(%(<script src="/assets/#{toc}.js" defer></script>))
  file = "#{out}/#{slug}.html"
  rendered = doc.to_html.gsub(/[ \t]+$/, '')
  if check
    stale << file unless File.file?(file) && File.read(file) == rendered
  else
    File.write(file, rendered)
  end
end
abort "Generated articles out of sync: #{stale.join(', ')}" unless stale.empty?
puts "#{pages.length} #{preview ? 'previews' : 'published article files'} #{check ? 'verified' : 'generated locally'}"
