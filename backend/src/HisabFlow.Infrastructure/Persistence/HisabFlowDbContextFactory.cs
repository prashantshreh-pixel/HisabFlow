using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace HisabFlow.Infrastructure.Persistence;

/// <summary>
/// Design-time factory for EF Core CLI tooling (dotnet ef migrations add / script).
/// </summary>
public class HisabFlowDbContextFactory : IDesignTimeDbContextFactory<HisabFlowDbContext>
{
    public HisabFlowDbContext CreateDbContext(string[] args)
    {
        var connectionString = Environment.GetEnvironmentVariable("HISABFLOW_CONNECTION_STRING")
            ?? @"Server=(localdb)\mssqllocaldb;Database=HisabFlowDB;Trusted_Connection=True;TrustServerCertificate=True;";

        var optionsBuilder = new DbContextOptionsBuilder<HisabFlowDbContext>();
        optionsBuilder.UseSqlServer(connectionString);

        return new HisabFlowDbContext(optionsBuilder.Options);
    }
}
