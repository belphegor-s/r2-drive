const Loader = () => (
  <div role="status" className="flex items-center justify-center py-16">
    <div className="size-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
    <span className="sr-only">Loading</span>
  </div>
);

export default Loader;
