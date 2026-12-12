require 'json'
# Some installed recipes use newer :test resources. They are test data, not build inputs.
class << Formula
  alias_method :source_original_resource, :resource
  def resource(name, klass=Resource, &block)
    return if klass == :test
    source_original_resource(name, klass, &block)
  end
end
def spec(r)
  { name: r.name, url: r.url, checksum: r.checksum.to_s, specs: r.specs }
end
result=ARGV.map do |file|
  f=Formulary.factory(file)
  patches=f.stable.patches.filter_map do |p|
    resource=p.instance_variable_get(:@resource)
    spec(resource) if resource && resource.respond_to?(:url)
  end
  { name: f.name, version: f.pkg_version.to_s, license: f.license,
    source: spec(f.stable), resources: f.resources.map { |r| spec(r) }, patches: patches }
end
puts JSON.generate(result)
