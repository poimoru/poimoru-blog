require 'nokogiri'
require 'open3'
require 'uri'

Dir.chdir(File.expand_path('..', __dir__))
paths = ARGV.empty? ? Dir.glob('articles/*.html') : ARGV
links = paths.flat_map do |file|
  Nokogiri::HTML(File.read(file)).css('a[href], img[src]').map { |node| node['href'] || node['src'] }
end.select do |url|
  uri = URI.parse(url)
  ['http', 'https'].include?(uri.scheme) && uri.host != 'poimoru-blog.satorunaoi0731.workers.dev'
rescue URI::InvalidURIError
  false
end.uniq

queue = Queue.new
links.each { |url| queue.push(url) }
findings = Queue.new
workers = Array.new([links.length, 4].min) do
  Thread.new do
    loop do
      url = begin
        queue.pop(true)
      rescue ThreadError
        break
      end
      code, _, status = Open3.capture3('curl', '-sSL', '--proto', '=http,https', '--proto-redir', '=http,https',
                                       '--max-redirs', '5', '--max-time', '15', '-o', File::NULL, '-w', '%{http_code}', '--', url)
      if code.match?(/\A(404|410)\z/)
        findings.push(['BROKEN', code, url])
      elsif !status.success? || !code.start_with?('2')
        findings.push(['UNVERIFIED', code, url])
      end
    end
  end
end
workers.each(&:join)
issues = []
issues << findings.pop until findings.empty?
issues.sort.each { |row| puts row.join(' ') }
puts "#{links.size} external URLs checked; #{issues.size} need follow-up"
exit 1 if issues.any? { |entry| entry.first == 'BROKEN' }
